package teiin.entry;

import static org.assertj.core.api.Assertions.assertThat;

import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import teiin.TestcontainersConfiguration;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class EntryMigrationTests {
    @Autowired
    DataSource dataSource;

    @Autowired
    JdbcClient jdbc;

    @Test
    void 移行前の申込を保持したまま送信キーを別の募集でも使える() {
        var migration = Flyway.configure().dataSource(dataSource).schemas("entry_upgrade");
        migration.target("2").load().migrate();
        jdbc.sql("""
                INSERT INTO entry_upgrade.event (id, request_id, title, starts_at, place, capacity)
                VALUES ('first', gen_random_uuid(), '募集名', now(), '場所', 1),
                       ('second', gen_random_uuid(), '募集名', now(), '場所', 1)
                """).update();
        jdbc.sql("""
                INSERT INTO entry_upgrade.entry (token, event_id, seq, request_id, name)
                VALUES ('first-entry', 'first', 1, gen_random_uuid(), 'あおい')
                """).update();

        migration.target("3").load().migrate();
        jdbc.sql("""
                INSERT INTO entry_upgrade.entry (token, event_id, seq, request_id, name)
                SELECT 'second-entry', 'second', 1, request_id, name
                  FROM entry_upgrade.entry WHERE token = 'first-entry'
                """).update();
        assertThat(jdbc.sql("SELECT token FROM entry_upgrade.entry ORDER BY event_id")
                        .query(String.class)
                        .list())
                .containsExactly("first-entry", "second-entry");
    }
}
