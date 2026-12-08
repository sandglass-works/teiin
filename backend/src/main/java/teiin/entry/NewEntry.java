package teiin.entry;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.UUID;

/**
 * 申し込む依頼。
 *
 * @param requestId 画面が送信ごとに作る値。同じ募集・同じ表示名への再送を1件にまとめる
 * @param name 参加表に出す表示名
 */
public record NewEntry(
        @NotNull UUID requestId,

        @NotBlank @Schema(minLength = 1, maxLength = NewEntry.MAX_NAME, description = "前後の空白を除いた文字列")
        @Pattern(regexp = NewEntry.TEXT_PATTERN) String name) {

    static final String TEXT_PATTERN = "^[^\\u0000]{1," + NewEntry.MAX_NAME + "}$";

    public NewEntry {
        if (name != null) {
            name = name.strip();
        }
    }

    /** 表示名の長さの上限（DB の CHECK と同じ）。 */
    static final int MAX_NAME = 30;
}
