package teiin.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import teiin.TestcontainersConfiguration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * API の OpenAPI と、画面の型の元にしている {@code frontend/src/api/openapi.json} がずれていないこと。
 *
 * <p>ずれたら {@code pnpm api:types} で書き直す（専用タスク {@code generateOpenApi} で書き、そこから画面の型を作る）。
 * 書き直した差分は PR に載るので、API の契約の変更がレビューで見える。
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class OpenApiSpecTests {

    /** 比較する契約。生成タスクでは別の出力先を渡す。 */
    static final Path SPEC = Path.of(System.getProperty("teiin.openapi.spec", "../frontend/src/api/openapi.json"));

    static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    MockMvcTester mvc;

    @Test
    void 画面の型の元にしているOpenAPIと同じ() throws IOException {
        var body = mvc.get().uri("/api/openapi.json").exchange();
        assertThat(body).hasStatusOk();
        JsonNode actual = JSON.readTree(body.getResponse().getContentAsString(StandardCharsets.UTF_8));

        String output = System.getProperty("teiin.openapi.output");
        if (output != null) {
            Files.writeString(
                    Path.of(output), JSON.writerWithDefaultPrettyPrinter().writeValueAsString(actual) + "\n");
            return;
        }

        assertThat(Files.exists(SPEC)).as("%s が無い。`pnpm api:types` で書く", SPEC).isTrue();
        assertThat(JSON.readTree(Files.readString(SPEC)))
                .as("API の OpenAPI と %s がずれている。`pnpm api:types` で書き直す", SPEC)
                .isEqualTo(actual);
    }
}
