package teiin.event;

import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 募集の読み書き（表 {@code event}）。 */
@Repository
class EventStore {

    /** 募集の ID の長さ（バイト）。128 ビットあれば当てずっぽうでは引けない。 */
    private static final int ID_BYTES = 16;

    private static final SecureRandom RANDOM = new SecureRandom();

    private static final Base64.Encoder ID_ENCODER = Base64.getUrlEncoder().withoutPadding();

    private final JdbcClient jdbc;

    EventStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 募集を作る。同じ {@code requestId} の募集が既にあれば、作らずにそれを返す（二重送信を DB の一意制約で1つにする）。
     *
     * <p>{@code DO UPDATE} で同じ値を書き戻すのは、ぶつかったときも既存の行を {@code RETURNING} で受け取るため。
     */
    Event create(NewEvent draft) {
        return jdbc.sql("""
                        INSERT INTO event (id, request_id, title, starts_at, place, capacity)
                        VALUES (:id, :requestId, :title, :startsAt, :place, :capacity)
                        ON CONFLICT (request_id) DO UPDATE SET request_id = EXCLUDED.request_id
                        RETURNING id, title, starts_at, place, capacity
                        """)
                .param("id", newId())
                .param("requestId", draft.requestId())
                .param("title", draft.title())
                .param("startsAt", OffsetDateTime.ofInstant(draft.startsAt(), ZoneOffset.UTC))
                .param("place", draft.place())
                .param("capacity", draft.capacity())
                .query(EventStore::toEvent)
                .single();
    }

    Optional<Event> find(String id) {
        return jdbc.sql("SELECT id, title, starts_at, place, capacity FROM event WHERE id = :id")
                .param("id", id)
                .query(EventStore::toEvent)
                .optional();
    }

    private static Event toEvent(ResultSet rs, int rowNum) throws SQLException {
        Instant startsAt = rs.getObject("starts_at", OffsetDateTime.class).toInstant();
        return new Event(
                rs.getString("id"), rs.getString("title"), startsAt, rs.getString("place"), rs.getInt("capacity"));
    }

    private static String newId() {
        byte[] bytes = new byte[ID_BYTES];
        RANDOM.nextBytes(bytes);
        return ID_ENCODER.encodeToString(bytes);
    }
}
