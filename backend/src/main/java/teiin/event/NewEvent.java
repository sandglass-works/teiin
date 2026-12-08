package teiin.event;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.UUID;

/**
 * 募集を作る依頼。
 *
 * @param requestId 画面が送信ごとに作る値。同じ値で二度送られても募集は1つ（最初の募集を返す）
 */
public record NewEvent(
        @NotNull UUID requestId,

        @NotBlank @Schema(minLength = 1, maxLength = EventDetails.MAX_TEXT, description = "前後の空白を除いた文字列")
        @Pattern(regexp = EventDetails.TEXT_PATTERN) String title,

        @NotNull Instant startsAt,

        @NotBlank @Schema(minLength = 1, maxLength = EventDetails.MAX_TEXT, description = "前後の空白を除いた文字列")
        @Pattern(regexp = EventDetails.TEXT_PATTERN) String place,

        @Schema(requiredMode = RequiredMode.REQUIRED) @Min(1) @Max(EventDetails.MAX_CAPACITY) int capacity) {

    public NewEvent {
        if (title != null) {
            title = title.strip();
        }
        if (place != null) {
            place = place.strip();
        }
    }
}
