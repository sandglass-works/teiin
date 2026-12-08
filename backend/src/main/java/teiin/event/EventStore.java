package teiin.event;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import teiin.RandomLinkValue;

/** 募集の読み書き（表 {@code event}）。 */
@Repository
class EventStore {

    private final JdbcClient jdbc;

    EventStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 募集を作る。同じ {@code requestId} の募集が既にあれば、最初の募集を返す。 */
    CreatedEvent create(NewEvent draft) {
        return jdbc.sql("""
                        INSERT INTO event (id, request_id, title, starts_at, place, capacity)
                        VALUES (:id, :requestId, :title, :startsAt, :place, :capacity)
                        ON CONFLICT (request_id) DO SELECT
                        RETURNING id, title, starts_at, place, capacity, closed, organizer_token
                        """)
                .param("id", RandomLinkValue.generate())
                .param("requestId", draft.requestId())
                .param("title", draft.title())
                .param("startsAt", OffsetDateTime.ofInstant(draft.startsAt(), ZoneOffset.UTC))
                .param("place", draft.place())
                .param("capacity", draft.capacity())
                .query((rs, rowNum) -> new CreatedEvent(toEvent(rs, rowNum), rs.getString("organizer_token")))
                .single();
    }

    Optional<Event> find(String id) {
        return jdbc.sql("SELECT id, title, starts_at, place, capacity, closed FROM event WHERE id = :id")
                .param("id", id)
                .query(EventStore::toEvent)
                .optional();
    }

    Optional<Event> findManaged(String token) {
        return jdbc.sql(
                        "SELECT id, title, starts_at, place, capacity, closed FROM event WHERE organizer_token = :token")
                .param("token", token)
                .query(EventStore::toEvent)
                .optional();
    }

    Optional<Event> edit(String token, EventDetails draft) {
        return jdbc.sql("""
                        UPDATE event SET title = :title, starts_at = :startsAt, place = :place, capacity = :capacity
                         WHERE organizer_token = :token
                        RETURNING id, title, starts_at, place, capacity, closed
                        """)
                .param("token", token)
                .param("title", draft.title())
                .param("startsAt", OffsetDateTime.ofInstant(draft.startsAt(), ZoneOffset.UTC))
                .param("place", draft.place())
                .param("capacity", draft.capacity())
                .query(EventStore::toEvent)
                .optional();
    }

    Optional<Event> close(String token) {
        return jdbc.sql("""
                        UPDATE event SET closed = true WHERE organizer_token = :token
                        RETURNING id, title, starts_at, place, capacity, closed
                        """).param("token", token).query(EventStore::toEvent).optional();
    }

    private static Event toEvent(ResultSet rs, int rowNum) throws SQLException {
        Instant startsAt = rs.getObject("starts_at", OffsetDateTime.class).toInstant();
        return new Event(
                rs.getString("id"),
                rs.getString("title"),
                startsAt,
                rs.getString("place"),
                rs.getInt("capacity"),
                rs.getBoolean("closed"));
    }
}
