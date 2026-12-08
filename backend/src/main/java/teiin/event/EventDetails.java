package teiin.event;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;

/** 幹事が編集できる募集の項目。 */
public record EventDetails(
        @NotBlank @Schema(minLength = 1, maxLength = EventDetails.MAX_TEXT, description = "前後の空白を除いた文字列")
        @Pattern(regexp = EventDetails.TEXT_PATTERN) String title,

        @NotNull Instant startsAt,

        @NotBlank @Schema(minLength = 1, maxLength = EventDetails.MAX_TEXT, description = "前後の空白を除いた文字列")
        @Pattern(regexp = EventDetails.TEXT_PATTERN) String place,

        @Schema(requiredMode = RequiredMode.REQUIRED) @Min(1) @Max(EventDetails.MAX_CAPACITY) int capacity) {

    static final String TEXT_PATTERN = "^[^\\u0000]{1," + EventDetails.MAX_TEXT + "}$";

    public EventDetails {
        if (title != null) {
            title = title.strip();
        }
        if (place != null) {
            place = place.strip();
        }
    }

    /** 題と場所の長さの上限（DB の CHECK と同じ）。 */
    static final int MAX_TEXT = 100;

    /** 定員の上限（DB の CHECK と同じ）。 */
    static final int MAX_CAPACITY = 999;
}
