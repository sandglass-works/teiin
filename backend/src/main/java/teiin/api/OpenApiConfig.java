package teiin.api;

import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.servers.Server;
import java.util.List;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.ProblemDetail;

/**
 * {@code /api/openapi.json} の出し方。画面の型はここから作る（{@code pnpm api:types}）。
 *
 * <p>出力は手元と CI で同じになるようにする（キーの並びは application.yaml、接続先はここで固定）。
 * 変わるたびに {@code frontend/src/api/openapi.json} との差で {@code OpenApiSpecTests} が落ちるため。
 */
@Configuration(proxyBeanMethods = false)
class OpenApiConfig {

    private static final String PROBLEM_DETAIL = "ProblemDetail";

    @Bean
    OpenAPI openApi() {
        // 接続先を固定しないと、リクエストを受けたホストとポートが書き込まれ、worktree ごとに出力が変わる。
        return new OpenAPI().info(new Info().title("teiin").version("v1")).servers(List.of(new Server().url("/")));
    }

    /**
     * エラーの形（ProblemDetail）は、それを返す操作の有無に関わらず型として出す。画面のエラーの扱いが参照する。
     *
     * <p>Java の型から読んだままだと実際の JSON と食い違うので直す。拡張の項目（{@code getProperties()}）は
     * {@code properties} の下ではなく最上位に並び、{@code title}・{@code status} は必ず入る
     * （{@code type} は既定値 {@code about:blank} のときは省略されることがある、{@code title} は既定で状態コードの名前）。
     */
    @Bean
    OpenApiCustomizer problemDetailSchema() {
        return openApi -> {
            var schemas = ModelConverters.getInstance().readAll(new AnnotatedType(ProblemDetail.class));
            Schema<?> problem = schemas.get(PROBLEM_DETAIL);
            if (problem == null) {
                throw new IllegalStateException("ProblemDetail の型を読めない");
            }
            problem.getProperties().remove("properties");
            problem.setRequired(List.of("title", "status"));
            problem.setAdditionalProperties(true);
            openApi.getComponents().addSchemas(PROBLEM_DETAIL, problem);
        };
    }
}
