package teiin.entry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static teiin.ConcurrentCalls.stop;
import static teiin.ConcurrentCalls.together;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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
import org.springframework.transaction.support.TransactionTemplate;
import teiin.TestcontainersConfiguration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class EntryApiTests {

    static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EntryStore store;

    @Autowired
    TransactionTemplate tx;

    JsonNode json(MvcTestResult result) {
        return JSON.readTree(result.getResponse().getContentAsByteArray());
    }

    /** 定員 {@code capacity} の募集を作り、その ID を返す。 */
    String event(int capacity) {
        var result = mvc.post()
                .uri("/api/events")
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(Map.of(
                        "requestId",
                        UUID.randomUUID(),
                        "title",
                        "フットサル",
                        "startsAt",
                        "2026-12-05T05:00:00Z",
                        "place",
                        "市民体育館",
                        "capacity",
                        capacity)))
                .exchange();
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return json(result).get("id").asString();
    }

    MvcTestResult post(String eventId, Map<String, ?> body) {
        return mvc.post()
                .uri("/api/events/{id}/entries", eventId)
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(body))
                .exchange();
    }

    /** 申し込み、本人に返る申込を返す。 */
    JsonNode enter(String eventId, String name) {
        var result = post(eventId, Map.of("requestId", UUID.randomUUID(), "name", name));
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return json(result);
    }

    JsonNode withdraw(String token) {
        var result = mvc.put().uri("/api/entries/{t}/withdrawal", token).exchange();
        assertThat(result).hasStatusOk();
        return json(result);
    }

    JsonNode mine(String token) {
        var result = mvc.get().uri("/api/entries/{t}", token).exchange();
        assertThat(result).hasStatusOk();
        return json(result);
    }

    Roster roster(String eventId) {
        return store.roster(eventId).orElseThrow();
    }

    int rows(String eventId) {
        return jdbc.sql("SELECT count(*) FROM entry WHERE event_id = :e")
                .param("e", eventId)
                .query(Integer.class)
                .single();
    }

    @Test
    void 定員までは参加確定_それより後はキャンセル待ちで_申込順に並ぶ() {
        String eventId = event(2);
        JsonNode a = enter(eventId, "あおい");
        JsonNode b = enter(eventId, "ぶんた");
        JsonNode c = enter(eventId, "ちなつ");
        JsonNode d = enter(eventId, "だいち");

        assertThat(a.get("status").asString()).isEqualTo("CONFIRMED");
        assertThat(b.get("status").asString()).isEqualTo("CONFIRMED");
        assertThat(c.get("status").asString()).isEqualTo("WAITLISTED");
        assertThat(c.get("waitingNumber").asInt()).isEqualTo(1);
        assertThat(d.get("waitingNumber").asInt()).isEqualTo(2);
        assertThat(a.get("eventId").asString()).isEqualTo(eventId);

        var result = mvc.get().uri("/api/events/{id}/entries", eventId).exchange();
        assertThat(result).hasStatusOk();
        assertThat(result).bodyJson().extractingPath("$.confirmed").isEqualTo(List.of("あおい", "ぶんた"));
        assertThat(result).bodyJson().extractingPath("$.waitlisted").isEqualTo(List.of("ちなつ", "だいち"));
    }

    @Test
    void 申し込むと取り消しリンクの値が返り_その値で自分の申込を引ける() {
        String eventId = event(8);
        var result = post(eventId, Map.of("requestId", UUID.randomUUID(), "name", "　あおい "));
        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode entry = json(result);
        String token = entry.get("token").asString();
        // 16 バイトを URL に載る Base64（パディング無し）にすると 22 文字。
        assertThat(token).matches("[A-Za-z0-9_-]{22}").isNotEqualTo(eventId);
        assertThat(result.getResponse().getHeader("Location")).isEqualTo("/api/entries/" + token);
        // 前後の空白は落として持つ。
        assertThat(entry.get("name").asString()).isEqualTo("あおい");
        assertThat(mine(token)).isEqualTo(entry);
        assertThat(enter(eventId, "あおい").get("token").asString()).isNotEqualTo(token);
    }

    RosterPage page(String id, int after) {
        var result = mvc.get()
                .uri("/api/events/{id}/roster?after={after}", id, after)
                .exchange();
        assertThat(result).hasStatusOk();
        return JSON.readValue(result.getResponse().getContentAsByteArray(), RosterPage.class);
    }

    @Test
    void 名簿は空でも定員ちょうどでも待ちが多くても全体の人数と最大20件を返す() {
        String id = event(20);
        assertThat(page(id, 0)).isEqualTo(new RosterPage(0, 0, List.of(), false));

        String boundaryToken = "";
        for (int i = 1; i <= 20; i++) {
            boundaryToken = enter(id, "同名").get("token").asString();
        }
        var full = page(id, 0);
        assertThat(full.confirmedCount()).isEqualTo(20);
        assertThat(full.waitlistedCount()).isZero();
        assertThat(full.entries()).hasSize(20);
        assertThat(full.hasNext()).isFalse();
        for (int i = 21; i <= 65; i++) {
            enter(id, "同名");
        }
        var first = page(id, 0);
        assertThat(first.entries()).isEqualTo(full.entries());
        assertThat(first.entries()).extracting(RosterPage.Row::seq).doesNotHaveDuplicates();
        assertThat(first.waitlistedCount()).isEqualTo(45);
        assertThat(first.hasNext()).isTrue();

        int cursor = first.entries().getLast().seq();
        withdraw(boundaryToken);
        var second = page(id, cursor);
        assertThat(second.confirmedCount()).isEqualTo(20);
        assertThat(second.waitlistedCount()).isEqualTo(44);
        assertThat(second.entries()).hasSize(20);
        assertThat(second.entries().getFirst()).isEqualTo(new RosterPage.Row(21, "同名", 20));
        assertThat(second.entries().get(1)).isEqualTo(new RosterPage.Row(22, "同名", 21));
        assertThat(page(id, 0).entries().getLast()).isEqualTo(second.entries().getFirst());
        var third = page(id, second.entries().getLast().seq());
        var last = page(id, third.entries().getLast().seq());
        assertThat(last.entries()).hasSize(5);
        assertThat(last.entries().getLast()).isEqualTo(new RosterPage.Row(65, "同名", 64));
        assertThat(last.hasNext()).isFalse();
        assertThat(page(id, 65)).isEqualTo(new RosterPage(20, 44, List.of(), false));
    }

    @Test
    void 新しい名簿は存在しない募集を404にし不正なカーソルを400にする() {
        assertThat(mvc.get().uri("/api/events/absent/roster")).hasStatus(HttpStatus.NOT_FOUND);
        String id = event(1);
        for (String after : List.of("-1", "invalid", "2147483648")) {
            assertThat(mvc.get().uri("/api/events/{id}/roster?after={after}", id, after))
                    .hasStatus(HttpStatus.BAD_REQUEST)
                    .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
        }
    }

    @Test
    void 参加表の並びには取り消しリンクの値が出ない() {
        String eventId = event(1);
        String a = enter(eventId, "あおい").get("token").asString();
        String b = enter(eventId, "ぶんた").get("token").asString();
        for (String path : List.of("entries", "roster")) {
            var result = mvc.get().uri("/api/events/{id}/{path}", eventId, path).exchange();
            assertThat(result).hasStatusOk();
            assertThat(new String(
                            result.getResponse().getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8))
                    .doesNotContain(a)
                    .doesNotContain(b);
        }
    }

    @Test
    void 本人用の応答はエラーを含めて保存禁止で_共有する参加表には適用しない() {
        String id = event(1);
        var created = post(id, Map.of("requestId", UUID.randomUUID(), "name", "あおい"));
        String token = json(created).get("token").asString();
        for (var result : List.of(
                created,
                mvc.get().uri("/api/entries/{token}", token).exchange(),
                mvc.put().uri("/api/entries/{token}/withdrawal", token).exchange(),
                mvc.get().uri("/api/entries/absent").exchange(),
                mvc.put().uri("/api/entries/absent/withdrawal").exchange(),
                post(id, Map.of()))) {
            assertThat(result.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        }
        var unacceptable = mvc.get()
                .uri("/api/entries/{token}", token)
                .accept(MediaType.TEXT_PLAIN)
                .exchange();
        assertThat(unacceptable).hasStatus(HttpStatus.NOT_ACCEPTABLE);
        assertThat(unacceptable.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        var shared = mvc.get().uri("/api/events/{id}/entries", id).exchange();
        assertThat(shared.getResponse().getHeader("Cache-Control")).isNotEqualTo("no-store");
    }

    @Test
    void 本人用画面が旧形式の申込と同じ状態と募集を一度の取得で受け取る() {
        String id = event(1);
        String token = enter(id, "あおい").get("token").asString();
        var view = mvc.get().uri("/api/entries/{token}/view", token).exchange();
        assertThat(view.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(view).hasStatusOk();
        assertThat(json(view).get("entry")).isEqualTo(mine(token));
        assertThat(json(view).get("event"))
                .isEqualTo(json(mvc.get().uri("/api/events/{id}", id).exchange()));
    }

    @Test
    void 表示名が空白だけのときは入力値を返さず修正する欄を示す() {
        String id = event(1);
        var invalid = post(id, Map.of("requestId", UUID.randomUUID(), "name", "　"));
        assertThat(invalid).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(invalid).bodyJson().extractingPath("$.fields").isEqualTo(List.of("name"));
    }

    @Test
    void 同じ表示名でも別の申込として受ける() {
        String eventId = event(8);
        enter(eventId, "あおい");
        enter(eventId, "あおい");
        assertThat(roster(eventId).confirmed()).containsExactly("あおい", "あおい");
    }

    @Test
    void 参加確定の人が辞退すると_待ちの先頭が参加確定になり_後ろの番号が詰まる() {
        String eventId = event(2);
        String a = enter(eventId, "あおい").get("token").asString();
        enter(eventId, "ぶんた");
        String c = enter(eventId, "ちなつ").get("token").asString();
        String d = enter(eventId, "だいち").get("token").asString();

        JsonNode withdrawn = withdraw(a);
        assertThat(withdrawn.get("status").asString()).isEqualTo("WITHDRAWN");
        assertThat(withdrawn.get("waitingNumber").asInt()).isZero();

        assertThat(roster(eventId)).isEqualTo(new Roster(List.of("ぶんた", "ちなつ"), List.of("だいち")));
        assertThat(mine(c).get("status").asString()).isEqualTo("CONFIRMED");
        assertThat(mine(d).get("waitingNumber").asInt()).isEqualTo(1);
    }

    @Test
    void キャンセル待ちの人が辞退すると_その後ろだけが詰まる() {
        String eventId = event(1);
        enter(eventId, "あおい");
        String b = enter(eventId, "ぶんた").get("token").asString();
        String c = enter(eventId, "ちなつ").get("token").asString();

        withdraw(b);

        assertThat(roster(eventId)).isEqualTo(new Roster(List.of("あおい"), List.of("ちなつ")));
        assertThat(mine(c).get("waitingNumber").asInt()).isEqualTo(1);
    }

    @Test
    void 辞退した申込は順番に戻らず_申し込み直すと最後尾() {
        String eventId = event(1);
        String a = enter(eventId, "あおい").get("token").asString();
        enter(eventId, "ぶんた");
        withdraw(a);

        JsonNode again = enter(eventId, "あおい");

        assertThat(again.get("status").asString()).isEqualTo("WAITLISTED");
        assertThat(roster(eventId)).isEqualTo(new Roster(List.of("ぶんた"), List.of("あおい")));
        assertThat(mine(a).get("status").asString()).isEqualTo("WITHDRAWN");
    }

    @Test
    void 辞退を二度送っても結果は同じで_最初の辞退の時刻が残る() {
        String eventId = event(1);
        String a = enter(eventId, "あおい").get("token").asString();
        JsonNode first = withdraw(a);
        var at = jdbc.sql("SELECT withdrawn_at FROM entry WHERE token = :t")
                .param("t", a)
                .query(java.time.OffsetDateTime.class)
                .single();

        assertThat(withdraw(a)).isEqualTo(first);
        assertThat(jdbc.sql("SELECT withdrawn_at FROM entry WHERE token = :t")
                        .param("t", a)
                        .query(java.time.OffsetDateTime.class)
                        .single())
                .isEqualTo(at);
    }

    @Test
    void 同じ送信を二度受けても申込は1つで_同じ取り消しリンクを返す() {
        String eventId = event(8);
        var body = Map.of("requestId", UUID.randomUUID(), "name", "あおい");
        JsonNode first = json(post(eventId, body));
        var second = post(eventId, Map.of("requestId", body.get("requestId"), "name", "　あおい "));
        assertThat(second).hasStatus(HttpStatus.CREATED);
        assertThat(json(second)).isEqualTo(first);
        assertThat(rows(eventId)).isEqualTo(1);
    }

    @Test
    void 同じ送信キーでも別の募集には別の申込が作られる() {
        String first = event(1);
        String second = event(1);
        var body = Map.of("requestId", UUID.randomUUID(), "name", "あおい");
        var firstResult = post(first, body);
        var secondResult = post(second, body);

        assertThat(firstResult).hasStatus(HttpStatus.CREATED);
        assertThat(secondResult).hasStatus(HttpStatus.CREATED);
        assertThat(json(secondResult).get("eventId").asString()).isEqualTo(second);
        String token = json(secondResult).get("token").asString();
        assertThat(token).isNotEqualTo(json(firstResult).get("token").asString());
        assertThat(secondResult.getResponse().getHeader("Location")).isEqualTo("/api/entries/" + token);
        assertThat(rows(first)).isOne();
        assertThat(rows(second)).isOne();
    }

    @Test
    void 同じ募集で送信キーの表示名が違うと本人用リンクを返さず409になる() {
        String eventId = event(1);
        UUID key = UUID.randomUUID();
        var created = post(eventId, Map.of("requestId", key, "name", "あおい"));
        String token = json(created).get("token").asString();
        var conflict = post(eventId, Map.of("requestId", key, "name", "ぶんた"));

        assertThat(conflict).hasStatus(HttpStatus.CONFLICT).hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(conflict.getResponse().getHeader("Location")).isNull();
        assertThat(json(conflict).toString()).doesNotContain(token);
        assertThat(roster(eventId).confirmed()).containsExactly("あおい");
    }

    @Test
    void 定員より多く同時に申し込んでも_全員ぶん記録され_順番が重ならず_先頭から定員までが参加確定() throws Exception {
        int capacity = 5;
        int senders = 24;
        String eventId = event(capacity);
        List<Callable<Entry>> tasks = new ArrayList<>();
        for (int i = 0; i < senders; i++) {
            var draft = new NewEntry(UUID.randomUUID(), "参加者" + i);
            tasks.add(() -> store.create(eventId, draft).orElseThrow());
        }

        together(tasks);

        assertThat(rows(eventId)).isEqualTo(senders);
        List<Integer> seqs = jdbc.sql("SELECT seq FROM entry WHERE event_id = :e ORDER BY seq")
                .param("e", eventId)
                .query(Integer.class)
                .list();
        assertThat(seqs).doesNotHaveDuplicates().hasSize(senders);

        Roster roster = roster(eventId);
        assertThat(roster.confirmed()).hasSize(capacity);
        assertThat(roster.waitlisted()).hasSize(senders - capacity);
        List<String> all = new ArrayList<>(roster.confirmed());
        all.addAll(roster.waitlisted());
        assertThat(all).doesNotHaveDuplicates();

        // 本人に見える状態と待ちの番号が、参加表の並びと食い違わない。
        List<String> tokens = jdbc.sql(
                        "SELECT token FROM entry WHERE event_id = :e AND withdrawn_at IS NULL ORDER BY seq")
                .param("e", eventId)
                .query(String.class)
                .list();
        for (int i = 0; i < tokens.size(); i++) {
            Entry entry = store.find(tokens.get(i)).orElseThrow();
            assertThat(entry.name()).isEqualTo(all.get(i));
            assertThat(entry.status()).isEqualTo(i < capacity ? EntryStatus.CONFIRMED : EntryStatus.WAITLISTED);
            assertThat(entry.waitingNumber()).isEqualTo(i < capacity ? 0 : i - capacity + 1);
        }
    }

    @Test
    void まだ確定していない申込があるあいだ_同じ募集への次の申込は待ち_その後ろに並ぶ() throws Exception {
        String eventId = event(1);
        var pool = Executors.newVirtualThreadPerTaskExecutor();
        try {
            // 先行トランザクションはこのスレッドで所有し、検査中に例外が出てもロールバックで解放する。
            Future<Entry> second = tx.execute(status -> {
                assertThat(store.create(eventId, new NewEntry(UUID.randomUUID(), "あおい")))
                        .isPresent();
                int blocker = connectionPid();
                var secondPid = new CompletableFuture<Integer>();
                var pending = pool.submit(() -> tx.execute(secondStatus -> {
                    secondPid.complete(connectionPid());
                    jdbc.sql("SET LOCAL lock_timeout = '15s'").update();
                    assertThat(roster(eventId).confirmed()).isEmpty();
                    return store.create(eventId, new NewEntry(UUID.randomUUID(), "ぶんた"))
                            .orElseThrow();
                }));
                int waiter = secondPid.orTimeout(10, TimeUnit.SECONDS).join();
                await().atMost(Duration.ofSeconds(10))
                        .until(() -> jdbc.sql("SELECT :blocker = ANY(pg_blocking_pids(:waiter))")
                                .param("blocker", blocker)
                                .param("waiter", waiter)
                                .query(Boolean.class)
                                .single());
                return pending;
            });
            assertThat(second.get(10, TimeUnit.SECONDS).status()).isEqualTo(EntryStatus.WAITLISTED);
        } finally {
            stop(pool);
        }
        assertThat(roster(eventId)).isEqualTo(new Roster(List.of("あおい"), List.of("ぶんた")));
    }

    @Test
    void 締切の確定を待つ申込は受けず_締切前に受け付けた申込の再送は同じリンクを返す() throws Exception {
        String id = event(1);
        var accepted = Map.of("requestId", UUID.randomUUID(), "name", "あおい");
        var first = json(post(id, accepted));
        String organizerToken = jdbc.sql("SELECT organizer_token FROM event WHERE id = :id")
                .param("id", id)
                .query(String.class)
                .single();
        var pool = Executors.newVirtualThreadPerTaskExecutor();
        try {
            Future<MvcTestResult> attempt = tx.execute(status -> {
                assertThat(mvc.put().uri("/api/manage/{t}/closure", organizerToken))
                        .hasStatusOk();
                int blocker = connectionPid();
                var waiting = new CompletableFuture<Integer>();
                var pending = pool.submit(() -> tx.execute(other -> {
                    waiting.complete(connectionPid());
                    jdbc.sql("SET LOCAL lock_timeout = '15s'").update();
                    return post(id, Map.of("requestId", UUID.randomUUID(), "name", "ぶんた"));
                }));
                int waiter = waiting.orTimeout(10, TimeUnit.SECONDS).join();
                await().atMost(Duration.ofSeconds(10))
                        .until(() -> jdbc.sql("SELECT :blocker = ANY(pg_blocking_pids(:waiter))")
                                .param("blocker", blocker)
                                .param("waiter", waiter)
                                .query(Boolean.class)
                                .single());
                return pending;
            });
            assertThat(attempt.get(10, TimeUnit.SECONDS))
                    .hasStatus(HttpStatus.CONFLICT)
                    .bodyJson()
                    .extractingPath("$.code")
                    .isEqualTo("event-closed");
        } finally {
            stop(pool);
        }
        var retry = post(id, accepted);
        assertThat(retry).hasStatus(HttpStatus.CREATED);
        assertThat(json(retry)).isEqualTo(first);
        assertThat(rows(id)).isOne();
    }

    int connectionPid() {
        return jdbc.sql("SELECT pg_backend_pid()").query(Integer.class).single();
    }

    @Test
    void 同じ送信が同時に届いても申込は1つで_同じ取り消しリンクを返す() throws Exception {
        String eventId = event(8);
        var same = new NewEntry(UUID.randomUUID(), "あおい");
        List<Callable<Entry>> tasks = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            tasks.add(() -> store.create(eventId, same).orElseThrow());
        }

        List<Entry> results = together(tasks);

        assertThat(results).containsOnly(results.getFirst());
        assertThat(rows(eventId)).isEqualTo(1);
    }

    @Test
    void 同じ取り消しリンクの辞退が同時に届いても_辞退は1回ぶんで_繰り上がるのは1人() throws Exception {
        String eventId = event(1);
        String a = enter(eventId, "あおい").get("token").asString();
        enter(eventId, "ぶんた");
        enter(eventId, "ちなつ");
        List<Callable<Entry>> tasks = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            tasks.add(() -> store.withdraw(a).orElseThrow());
        }

        List<Entry> results = together(tasks);

        assertThat(results).allSatisfy(e -> assertThat(e.status()).isEqualTo(EntryStatus.WITHDRAWN));
        assertThat(roster(eventId)).isEqualTo(new Roster(List.of("ぶんた"), List.of("ちなつ")));
    }

    @Test
    void 辞退と申込が同時に届いても_参加確定は定員を超えず_空きがあるのに待ちが残らない() throws Exception {
        int capacity = 4;
        String eventId = event(capacity);
        List<String> first = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            first.add(enter(eventId, "先" + i).get("token").asString());
        }
        List<Callable<Entry>> tasks = new ArrayList<>();
        // 参加確定の3人とキャンセル待ちの1人が辞退し、同時に6人が申し込む。
        for (String token : List.of(first.get(0), first.get(1), first.get(3), first.get(5))) {
            tasks.add(() -> store.withdraw(token).orElseThrow());
        }
        for (int i = 0; i < 6; i++) {
            var draft = new NewEntry(UUID.randomUUID(), "後" + i);
            tasks.add(() -> store.create(eventId, draft).orElseThrow());
        }

        together(tasks);

        Roster roster = roster(eventId);
        // 残るのは 8 - 4 + 6 = 10 人。先に申し込んでいた人が、後から来た人より前に並ぶ。
        assertThat(roster.confirmed()).containsExactly("先2", "先4", "先6", "先7");
        assertThat(roster.waitlisted())
                .hasSize(6)
                .allSatisfy(name -> assertThat(name).startsWith("後"));
    }

    static List<Map<String, Object>> badDrafts() {
        var bad = new ArrayList<Map<String, Object>>();
        for (String name : List.of("", " 　", "あ".repeat(31), "𠮷".repeat(31), "あ\0お")) {
            bad.add(Map.of("requestId", UUID.randomUUID(), "name", name));
        }
        bad.add(Map.of("requestId", "uuid ではない", "name", "あおい"));
        for (String missing : List.of("requestId", "name")) {
            var body = new HashMap<String, Object>(Map.of("requestId", UUID.randomUUID(), "name", "あおい"));
            body.remove(missing);
            bad.add(body);
        }
        return bad;
    }

    @ParameterizedTest
    @MethodSource("badDrafts")
    void 表示名が空か長すぎるか_送信の値が無ければ400のProblemDetailで_申込を作らない(Map<String, Object> body) {
        String eventId = event(8);
        assertThat(post(eventId, body))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(rows(eventId)).isZero();
    }

    @Test
    void 表示名は30文字まで受ける() {
        String eventId = event(8);
        assertThat(enter(eventId, "あ".repeat(30)).get("name").asString()).hasSize(30);
        String limit = "𠮷".repeat(30);
        assertThat(enter(eventId, "　" + limit + " ").get("name").asString()).isEqualTo(limit);
    }

    @Test
    void 無い募集への申込と並びは404のProblemDetail() {
        assertThat(post("no-such-event", Map.of("requestId", UUID.randomUUID(), "name", "あおい")))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(mvc.get().uri("/api/events/{id}/entries", "no-such-event"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }

    @Test
    void 無い取り消しリンクは_見るのも辞退も404のProblemDetail() {
        assertThat(mvc.get().uri("/api/entries/{t}", "no-such-entry"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(mvc.put().uri("/api/entries/{t}/withdrawal", "no-such-entry"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }
}
