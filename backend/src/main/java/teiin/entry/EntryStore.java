package teiin.entry;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import teiin.RandomLinkValue;
import teiin.event.Event;

/**
 * 申込の読み書き（表 {@code entry}）。
 *
 * <p>参加確定かキャンセル待ちかは保存しない。辞退していない申込を申込順（{@code seq}）に並べ、先頭から定員までを
 * 参加確定とみなす。辞退は1行の更新だけで、繰り上がりの処理は無い（読むたびに数え直す）。
 */
@Repository
class EntryStore {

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
                            UPDATE event SET entry_count = entry_count + 1 WHERE id = :eventId AND NOT closed
                            RETURNING entry_count
                        ), accepted AS (
                            INSERT INTO entry (token, event_id, seq, request_id, name)
                            SELECT :token, :eventId, entry_count, :requestId, :name FROM slot
                            ON CONFLICT (event_id, request_id) DO SELECT WHERE entry.name = EXCLUDED.name
                            RETURNING token
                        )
                        SELECT (SELECT token FROM accepted) AS token FROM slot
                        """)
                .param("token", RandomLinkValue.generate())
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
                .or(() -> retryAfterClosure(eventId, draft))
                .flatMap(this::find);
    }

    /** 締切と競合したときも、締切前に受け付けた申込の再送だけは元のリンクを返す。 */
    private Optional<String> retryAfterClosure(String eventId, NewEntry draft) {
        return jdbc.sql("""
                        SELECT e.token FROM event ev LEFT JOIN entry e
                            ON e.event_id = ev.id AND e.request_id = :requestId AND e.name = :name
                         WHERE ev.id = :eventId AND ev.closed
                        """)
                .param("eventId", eventId)
                .param("requestId", draft.requestId())
                .param("name", draft.name())
                .query((rs, rowNum) -> {
                    String token = rs.getString("token");
                    if (token == null) throw new EventClosed();
                    return token;
                })
                .optional();
    }

    /** 取り消しリンクの値から、申込と今の状態を引く。 */
    Optional<Entry> find(String token) {
        return findView(token).map(EntryView::entry);
    }

    Optional<EntryView> findView(String token) {
        return jdbc.sql("""
                        SELECT e.token, e.event_id, e.name, e.withdrawn_at IS NOT NULL AS withdrawn,
                               ev.capacity, ev.closed, ev.title, ev.place, ev.starts_at,
                               (SELECT count(*) FROM entry a
                                 WHERE a.event_id = e.event_id AND a.withdrawn_at IS NULL AND a.seq <= e.seq) AS rank
                          FROM entry e JOIN event ev ON ev.id = e.event_id
                         WHERE e.token = :token
                        """).param("token", token).query(EntryStore::toView).optional();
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

    private static final int PAGE_SIZE = 20;

    private record Counts(int capacity, int total, int skipped) {}

    /** 集計と名簿の間に辞退が入っても、同じ時点の人数と順位を返す。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Optional<RosterPage> rosterPage(String eventId, int after) {
        return jdbc.sql("""
                        SELECT capacity, total, skipped FROM event
                        CROSS JOIN (
                            SELECT count(*) AS total, count(*) FILTER (WHERE seq <= :after) AS skipped
                              FROM entry WHERE event_id = :eventId AND withdrawn_at IS NULL
                        ) counts
                        WHERE id = :eventId
                        """)
                .param("eventId", eventId)
                .param("after", after)
                .query(Counts.class)
                .optional()
                .map(counts -> {
                    var entries = jdbc.sql("""
                                    SELECT seq, name FROM entry
                                     WHERE event_id = :eventId AND withdrawn_at IS NULL AND seq > :after
                                     ORDER BY seq LIMIT :size
                                    """)
                            .param("eventId", eventId)
                            .param("after", after)
                            .param("size", PAGE_SIZE)
                            .query((rs, i) -> new RosterPage.Row(
                                    rs.getInt("seq"), rs.getString("name"), counts.skipped() + i + 1))
                            .list();
                    int confirmed = Math.min(counts.capacity(), counts.total());
                    return new RosterPage(
                            confirmed,
                            counts.total() - confirmed,
                            entries,
                            counts.total() - counts.skipped() > entries.size());
                });
    }

    private static EntryView toView(ResultSet rs, int rowNum) throws SQLException {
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
        String eventId = rs.getString("event_id");
        var entry = new Entry(rs.getString("token"), eventId, rs.getString("name"), status, waitingNumber);
        var event = new Event(
                eventId,
                rs.getString("title"),
                rs.getObject("starts_at", OffsetDateTime.class).toInstant(),
                rs.getString("place"),
                capacity,
                rs.getBoolean("closed"));
        return new EntryView(entry, event);
    }
}
