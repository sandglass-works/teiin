package teiin;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 手元のサンプルの募集（{@code scripts/seed/sample.sql}。{@code pnpm db:seed} と compose の seed が流す）。
 *
 * <p>マイグレーションの外に置いた SQL なので、表を変えたときに置き去りになりやすい。いまの表に流せて、
 * 見せたい3つの状態になることを API 越しに確かめる。
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class SampleDataTests {

    static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    MockMvcTester mvc;

    @Autowired
    DataSource dataSource;

    @BeforeEach
    void seed() {
        new ResourceDatabasePopulator(new FileSystemResource(Path.of(System.getProperty("teiin.seed.sql"))))
                .execute(dataSource);
    }

    JsonNode get(String uri, String id) {
        MvcTestResult result = mvc.get().uri(uri, id).exchange();
        assertThat(result).hasStatus(HttpStatus.OK);
        return JSON.readTree(result.getResponse().getContentAsByteArray());
    }

    List<String> names(String eventId, String field) {
        return get("/api/events/{id}/entries", eventId)
                .get(field)
                .valueStream()
                .map(JsonNode::asString)
                .toList();
    }

    @Test
    void 定員ちょうどの募集は全員が参加確定でキャンセル待ちがいない() {
        assertThat(get("/api/events/{id}", "sample-full").get("capacity").asInt())
                .isEqualTo(8);
        assertThat(names("sample-full", "confirmed")).hasSize(8);
        assertThat(names("sample-full", "waitlisted")).isEmpty();
    }

    @Test
    void キャンセル待ちありの募集は定員までが参加確定で残りが申込順に待つ() {
        assertThat(names("sample-waitlist", "confirmed")).hasSize(8);
        assertThat(names("sample-waitlist", "waitlisted")).containsExactly("いつき", "じゅん", "かな");
    }

    @Test
    void 辞退で繰り上がった後の募集は待ちの先頭だった人が参加確定に入っている() {
        assertThat(names("sample-promoted", "confirmed")).containsExactly("あおい", "ちなつ", "だいき", "えり");
        assertThat(names("sample-promoted", "waitlisted")).containsExactly("ふみや");
    }

    @Test
    void 日時はいつ流しても先の土曜14時になる() {
        Instant startsAt = Instant.parse(
                get("/api/events/{id}", "sample-full").get("startsAt").asString());
        var local = startsAt.atZone(ZoneId.of("Asia/Tokyo"));

        assertThat(startsAt).isAfter(Instant.now());
        assertThat(local.getDayOfWeek()).isEqualTo(DayOfWeek.SATURDAY);
        assertThat(local.getHour()).isEqualTo(14);
    }

    @Test
    void 申し込んだ後に流し直すと最初の状態に戻り続きの申込順も取れる() {
        enter("きよし");
        assertThat(names("sample-waitlist", "waitlisted")).hasSize(4);

        seed();
        assertThat(names("sample-waitlist", "waitlisted")).containsExactly("いつき", "じゅん", "かな");

        enter("くみ");
        assertThat(names("sample-waitlist", "waitlisted")).containsExactly("いつき", "じゅん", "かな", "くみ");
    }

    void enter(String name) {
        var result = mvc.post()
                .uri("/api/events/{id}/entries", "sample-waitlist")
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(Map.of("requestId", UUID.randomUUID(), "name", name)))
                .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
    }
}
