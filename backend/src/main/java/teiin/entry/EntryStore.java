package teiin.entry;

import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * 申込の読み書き（表 {@code entry}）。
 *
 * <p>参加確定かキャンセル待ちかは保存しない。辞退していない申込を申込順（{@code seq}）に並べ、先頭から定員までを
 * 参加確定とみなす。辞退は1行の更新だけで、繰り上がりの処理は無い（読むたびに数え直す）。
 */
@Repository
class EntryStore {

    /** 取り消しリンクの値の長さ（バイト）。128 ビットあれば当てずっぽうでは引けない。 */
    private static final int TOKEN_BYTES = 16;

    private static final SecureRandom RANDOM = new SecureRandom();

    private static final Base64.Encoder TOKEN_ENCODER = Base64.getUrlEncoder().withoutPadding();

    private final JdbcClient jdbc;

    EntryStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 申し込む。募集が無ければ空を返す。同じ募集に同じ入力が再送されたときは元の申込を返す。
     *
     * <p>申込順は、募集の行の {@code entry_count} を進めて取る。この更新が行のロックを確定まで持つので、同じ募集への
     * 申込は1つずつ通り、番号の順と確定の順がそろう（一度見えた申込の前に、後から別の申込が入らない）。
     * 二重送信では番号を1つ飛ばすが、順番にしか使わないので構わない。
     */
    Optional<Entry> create(String eventId, NewEntry draft) {
        return jdbc.sql("""
                        WITH slot AS (
                            UPDATE event SET entry_count = entry_count + 1 WHERE id = :eventId
                            RETURNING entry_count
                        ), accepted AS (
                            INSERT INTO entry (token, event_id, seq, request_id, name)
                            SELECT :token, :eventId, entry_count, :requestId, :name FROM slot
                            ON CONFLICT (event_id, request_id) DO SELECT WHERE entry.name = EXCLUDED.name
                            RETURNING token
                        )
                        SELECT (SELECT token FROM accepted) AS token FROM slot
                        """)
                .param("token", newToken())
                .param("eventId", eventId)
                .param("requestId", draft.requestId())
                .param("name", draft.name())
                .query((rs, rowNum) -> {
                    String token = rs.getString("token");
                    if (token == null) {
                        throw new EntryRequestConflict();
                    }
                    return token;
                })
                .optional()
                .flatMap(this::find);
    }

    /** 取り消しリンクの値から、申込と今の状態を引く。 */
    Optional<Entry> find(String token) {
        return jdbc.sql("""
                        SELECT e.token, e.event_id, e.name, e.withdrawn_at IS NOT NULL AS withdrawn, ev.capacity,
                               (SELECT count(*) FROM entry a
                                 WHERE a.event_id = e.event_id AND a.withdrawn_at IS NULL AND a.seq <= e.seq) AS rank
                          FROM entry e JOIN event ev ON ev.id = e.event_id
                         WHERE e.token = :token
                        """).param("token", token).query(EntryStore::toEntry).optional();
    }

    /**
     * 辞退する。申込が無ければ空を返す。既に辞退していれば何も変えず、辞退済みの申込を返す
     * （何度送られても、同時に送られても、辞退は1回ぶん）。
     */
    Optional<Entry> withdraw(String token) {
        jdbc.sql("UPDATE entry SET withdrawn_at = now() WHERE token = :token AND withdrawn_at IS NULL")
                .param("token", token)
                .update();
        return find(token);
    }

    /** 参加表に出す並び。募集が無ければ空を返す。 */
    Optional<Roster> roster(String eventId) {
        Optional<Integer> capacity = jdbc.sql("SELECT capacity FROM event WHERE id = :eventId")
                .param("eventId", eventId)
                .query(Integer.class)
                .optional();
        if (capacity.isEmpty()) {
            return Optional.empty();
        }
        List<String> names = jdbc.sql(
                        "SELECT name FROM entry WHERE event_id = :eventId AND withdrawn_at IS NULL ORDER BY seq")
                .param("eventId", eventId)
                .query((rs, rowNum) -> rs.getString("name"))
                .list();
        int confirmed = Math.min(capacity.get(), names.size());
        return Optional.of(new Roster(
                List.copyOf(names.subList(0, confirmed)), List.copyOf(names.subList(confirmed, names.size()))));
    }

    private static Entry toEntry(ResultSet rs, int rowNum) throws SQLException {
        int rank = rs.getInt("rank");
        int capacity = rs.getInt("capacity");
        EntryStatus status;
        if (rs.getBoolean("withdrawn")) {
            status = EntryStatus.WITHDRAWN;
        } else if (rank <= capacity) {
            status = EntryStatus.CONFIRMED;
        } else {
            status = EntryStatus.WAITLISTED;
        }
        int waitingNumber = status == EntryStatus.WAITLISTED ? rank - capacity : 0;
        return new Entry(rs.getString("token"), rs.getString("event_id"), rs.getString("name"), status, waitingNumber);
    }

    private static String newToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        RANDOM.nextBytes(bytes);
        return TOKEN_ENCODER.encodeToString(bytes);
    }
}
