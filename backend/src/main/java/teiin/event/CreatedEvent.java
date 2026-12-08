package teiin.event;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

/** 作成した幹事だけに返す募集と幹事用リンクの値。 */
public record CreatedEvent(
        @JsonUnwrapped Event event,
        @Schema(requiredMode = RequiredMode.REQUIRED) String organizerToken) {}
