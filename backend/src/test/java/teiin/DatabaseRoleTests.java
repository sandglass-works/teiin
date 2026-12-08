package teiin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.sql.DriverManager;
import java.sql.SQLException;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

@Testcontainers
class DatabaseRoleTests {
    @Container
    static final PostgreSQLContainer DB = new PostgreSQLContainer(TestcontainersConfiguration.POSTGRES_IMAGE)
            .withCopyFileToContainer(MountableFile.forHostPath("../scripts/db/prepare.sql"), "/prepare.sql");

    @Test
    void 旧DBの募集と履歴を引き継ぎ実行用ロールの権限をそのDBに限る() throws Exception {
        String legacy = DB.getDatabaseName();
        Flyway.configure()
                .dataSource(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword())
                .target("2")
                .load()
                .migrate();
        try (var conn = DB.createConnection("");
                var sql = conn.createStatement()) {
            sql.execute("CREATE DATABASE wt_empty");
            sql.execute("""
                    INSERT INTO event (id, request_id, title, starts_at, place, capacity)
                    VALUES ('original', gen_random_uuid(), '募集名', now(), '場所', 1)
                    """);
        }

        prepareAndMigrate(legacy);
        prepareAndMigrate(legacy);
        prepareAndMigrate("wt_empty");

        try (var conn = DriverManager.getConnection(DB.getJdbcUrl(), "app_" + legacy, "fixture-app");
                var sql = conn.createStatement()) {
            try (var rows = sql.executeQuery("SELECT title FROM event WHERE id = 'original'")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo("募集名");
            }
            assertThat(sql.executeUpdate("""
                    INSERT INTO event (id, request_id, title, starts_at, place, capacity)
                    SELECT 'created', gen_random_uuid(), title, starts_at, place, capacity FROM event WHERE id = 'original'
                    """)).isOne();
            assertThat(sql.executeUpdate("UPDATE event SET entry_count = entry_count + 1 WHERE id = 'created'"))
                    .isOne();
            assertThat(sql.executeUpdate("""
                    UPDATE event SET title = '練習会', starts_at = now(), place = '広場', capacity = 8
                     WHERE id = 'created'
                    """)).isOne();
            assertThat(sql.executeUpdate("UPDATE event SET closed = true WHERE id = 'created'"))
                    .isOne();
            assertThat(sql.executeUpdate("""
                    INSERT INTO entry (token, event_id, seq, request_id, name)
                    VALUES ('first', 'created', 1, gen_random_uuid(), 'あおい')
                    """)).isOne();
            assertThat(sql.executeUpdate("UPDATE entry SET withdrawn_at = now() WHERE token = 'first'"))
                    .isOne();
            for (String denied : new String[] {
                "CREATE DATABASE forbidden",
                "DROP TABLE entry",
                "DELETE FROM event",
                "UPDATE event SET organizer_token = 'another-token'",
                "UPDATE flyway_schema_history SET success = false"
            }) {
                assertThat(assertThrows(SQLException.class, () -> sql.execute(denied))
                                .getSQLState())
                        .as(denied)
                        .isEqualTo("42501");
            }
        }
        // もう一方の database には接続する段階で拒否される。
        var refused = assertThrows(
                SQLException.class,
                () -> DriverManager.getConnection(url("wt_empty"), "app_" + legacy, "fixture-app")
                        .close());
        assertThat(refused.getSQLState()).isEqualTo("42501");
    }

    static String url(String database) {
        return "jdbc:postgresql://" + DB.getHost() + ":" + DB.getMappedPort(5432) + "/" + database;
    }

    static void prepareAndMigrate(String database) throws Exception {
        var result = DB.execInContainer(
                "env",
                "TEIIN_APP_ROLE=app_" + database,
                "TEIIN_APP_PASSWORD=fixture-app",
                "TEIIN_MIGRATE_ROLE=migrate_" + database,
                "TEIIN_MIGRATE_PASSWORD=fixture-migrate",
                "psql",
                "-Xq",
                "-U",
                DB.getUsername(),
                "-d",
                database,
                "-f",
                "/prepare.sql");
        assertThat(result.getExitCode()).as(result.getStderr()).isZero();
        // Compose と pnpm dev が使うのと同じプロファイルで履歴の検証・DDL・権限付与まで流す。
        try (var context = new SpringApplicationBuilder(TeiinApplication.class)
                .profiles("migrate")
                .run(
                        "--spring.datasource.url=" + url(database),
                        "--spring.datasource.username=migrate_" + database,
                        "--spring.datasource.password=fixture-migrate",
                        "--TEIIN_APP_ROLE=app_" + database)) {
            assertThat(context.isActive()).isTrue();
        }
    }
}
