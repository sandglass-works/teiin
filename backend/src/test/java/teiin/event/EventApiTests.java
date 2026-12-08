package teiin.event;

import static org.assertj.core.api.Assertions.assertThat;
import static teiin.ConcurrentCalls.together;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import teiin.TestcontainersConfiguration;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class EventApiTests {

    static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EventStore store;

    /** 土曜 14 時（日本時間）＝ 05:00 UTC。 */
    static final String STARTS_AT = "2026-12-05T05:00:00Z";

    static Map<String, Object> draft(UUID requestId) {
        return Map.of("requestId", requestId, "title", "フットサル", "startsAt", STARTS_AT, "place", "市民体育館", "capacity", 8);
    }

    MvcTestResult post(Map<String, ?> body) {
        return mvc.post()
                .uri("/api/events")
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(body))
                .exchange();
    }

    String createdId(Map<String, ?> body) {
        var result = post(body);
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return JSON.readTree(result.getResponse().getContentAsByteArray())
                .get("id")
                .asString();
    }

    int rowsFor(UUID requestId) {
        return jdbc.sql("SELECT count(*) FROM event WHERE request_id = :r")
                .param("r", requestId)
                .query(Integer.class)
                .single();
    }

    @Test
    void 作ると参加表のリンクに載せるIDと中身が返り_そのIDで同じ中身を引ける() {
        var result = post(draft(UUID.randomUUID()));
        assertThat(result).hasStatus(HttpStatus.CREATED);
        var json = assertThat(result).bodyJson();
        json.extractingPath("$.title").isEqualTo("フットサル");
        json.extractingPath("$.startsAt").isEqualTo(STARTS_AT);
        json.extractingPath("$.place").isEqualTo("市民体育館");
        json.extractingPath("$.capacity").isEqualTo(8);

        String id = JSON.readTree(result.getResponse().getContentAsByteArray())
                .get("id")
                .asString();
        assertThat(result.getResponse().getHeader("Location")).isEqualTo("/api/events/" + id);

        var fetched = mvc.get().uri("/api/events/{id}", id).exchange();
        assertThat(fetched).hasStatusOk();
        assertThat(fetched).bodyJson().extractingPath("$.title").isEqualTo("フットサル");
        assertThat(fetched).bodyJson().extractingPath("$.startsAt").isEqualTo(STARTS_AT);
        assertThat(fetched).bodyJson().extractingPath("$.capacity").isEqualTo(8);
    }

    @Test
    void 公開の募集IDでは幹事の操作ができず_幹事用リンクだけで編集と締切ができる() {
        var created = post(draft(UUID.randomUUID()));
        assertThat(created).hasStatus(HttpStatus.CREATED);
        assertThat(created.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        var body = JSON.readTree(created.getResponse().getContentAsByteArray());
        String id = body.get("id").asString();
        String token = body.get("organizerToken").asString();
        assertThat(token).isNotBlank().isNotEqualTo(id);
        var details = Map.of("title", " 練習会 ", "place", "公園", "startsAt", STARTS_AT, "capacity", 2);

        for (var result : List.of(
                mvc.get().uri("/api/manage/{t}", id).exchange(),
                edit(id, details),
                mvc.put().uri("/api/manage/{t}/closure", id).exchange())) {
            assertThat(result).hasStatus(HttpStatus.NOT_FOUND);
            assertThat(result.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        }

        var managed = mvc.get().uri("/api/manage/{t}", token).exchange();
        assertThat(managed).hasStatusOk().bodyJson().extractingPath("$.closed").isEqualTo(false);
        assertThat(managed.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(edit(token, Map.of("capacity", 0))).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(edit(token, details))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.title")
                .isEqualTo("練習会");
        for (int i = 0; i < 2; i++) {
            assertThat(mvc.put().uri("/api/manage/{t}/closure", token))
                    .hasStatusOk()
                    .bodyJson()
                    .extractingPath("$.closed")
                    .isEqualTo(true);
        }
        assertThat(edit(token, details))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.closed")
                .isEqualTo(true);
        var shared = mvc.get().uri("/api/events/{id}", id).exchange();
        assertThat(shared).hasStatusOk();
        var event = JSON.readTree(shared.getResponse().getContentAsByteArray());
        assertThat(event.has("organizerToken")).isFalse();
        assertThat(event.toString()).doesNotContain(token);
        assertThat(event.get("closed").asBoolean()).isTrue();
        assertThat(event.get("capacity").asInt()).isEqualTo(2);
    }

    MvcTestResult edit(String token, Map<String, ?> details) {
        return mvc.put()
                .uri("/api/manage/{t}", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(details))
                .exchange();
    }

    @Test
    void IDは128ビットの乱数で_作るたびに違う() {
        String a = createdId(draft(UUID.randomUUID()));
        String b = createdId(draft(UUID.randomUUID()));
        // 16 バイトを URL に載る Base64（パディング無し）にすると 22 文字。
        assertThat(a).matches("[A-Za-z0-9_-]{22}");
        assertThat(b).matches("[A-Za-z0-9_-]{22}").isNotEqualTo(a);
    }

    @Test
    void 題と場所の前後の空白は落として持つ() {
        var body = new HashMap<String, Object>(draft(UUID.randomUUID()));
        body.put("title", "　フットサル ");
        body.put("place", " 市民体育館　");
        var result = post(body);
        assertThat(result).bodyJson().extractingPath("$.title").isEqualTo("フットサル");
        assertThat(result).bodyJson().extractingPath("$.place").isEqualTo("市民体育館");
    }

    @Test
    void 題と場所には前後の空白を落とした100コードポイントを保存できる() {
        var body = new HashMap<String, Object>(draft(UUID.randomUUID()));
        String limit = "𠮷".repeat(100);
        body.put("title", " " + limit + "　");
        body.put("place", limit);
        var result = post(body);
        assertThat(result).hasStatus(HttpStatus.CREATED);
        assertThat(result).bodyJson().extractingPath("$.title").isEqualTo(limit);
        assertThat(result).bodyJson().extractingPath("$.place").isEqualTo(limit);
    }

    @Test
    void 同じ送信キーで内容を変えても最初の募集を返し_行を更新しない() {
        UUID requestId = UUID.randomUUID();
        var first = post(draft(requestId));
        assertThat(first).hasStatus(HttpStatus.CREATED);
        // xmin はこの行の版を作ったトランザクション。値が同じでも UPDATE すれば変わる。
        var version = jdbc.sql("SELECT xmin::text FROM event WHERE request_id = :r")
                .param("r", requestId)
                .query(String.class);
        String originalVersion = version.single();

        var retry = new HashMap<>(draft(requestId));
        retry.put("title", "バスケットボール");
        var second = post(retry);
        assertThat(second).hasStatus(HttpStatus.CREATED);
        assertThat(JSON.readTree(second.getResponse().getContentAsByteArray()))
                .isEqualTo(JSON.readTree(first.getResponse().getContentAsByteArray()));
        assertThat(version.single()).isEqualTo(originalVersion);
        assertThat(rowsFor(requestId)).isEqualTo(1);
    }

    @Test
    void 同じ送信が同時に届いても募集は1つ() throws Exception {
        UUID requestId = UUID.randomUUID();
        NewEvent same = new NewEvent(requestId, "フットサル", Instant.parse(STARTS_AT), "市民体育館", 8);
        List<Callable<CreatedEvent>> tasks = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            tasks.add(() -> store.create(same));
        }
        var results = together(tasks);
        assertThat(results).containsOnly(results.getFirst());
        assertThat(rowsFor(requestId)).isEqualTo(1);
    }

    static List<Map<String, Object>> badDrafts() {
        var bad = new ArrayList<Map<String, Object>>();
        for (var change : List.<Map.Entry<String, Object>>of(
                Map.entry("title", " "),
                Map.entry("title", "あ".repeat(101)),
                Map.entry("place", ""),
                Map.entry("place", "あ".repeat(101)),
                Map.entry("title", "𠮷".repeat(101)),
                Map.entry("place", "𠮷".repeat(101)),
                Map.entry("title", "題\0"),
                Map.entry("place", "場\0所"),
                Map.entry("capacity", 0),
                Map.entry("capacity", 1000),
                Map.entry("startsAt", "土曜の14時"))) {
            var body = new HashMap<String, Object>(draft(UUID.randomUUID()));
            body.put(change.getKey(), change.getValue());
            bad.add(body);
        }
        for (String missing : List.of("requestId", "title", "startsAt", "place", "capacity")) {
            var body = new HashMap<String, Object>(draft(UUID.randomUUID()));
            body.remove(missing);
            bad.add(body);
        }
        return bad;
    }

    @ParameterizedTest
    @MethodSource("badDrafts")
    void 入力が足りないか範囲の外なら400のProblemDetailで_募集を作らない(Map<String, Object> body) {
        var result = post(body);
        assertThat(result).hasStatus(HttpStatus.BAD_REQUEST).hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
        Object requestId = body.get("requestId");
        if (requestId != null) {
            assertThat(rowsFor(UUID.fromString(requestId.toString()))).isZero();
        }
    }

    @Test
    void 無いIDは404のProblemDetail() {
        assertThat(mvc.get().uri("/api/events/{id}", "no-such-event"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.status")
                .isEqualTo(404);
    }
}
