package teiin.entry;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/**
 * 申し込む依頼。
 *
 * @param requestId 画面が送信ごとに作る値。同じ値で二度送られても申込は1つ（最初の申込を返す）
 * @param name 参加表に出す表示名
 */
public record NewEntry(
        @NotNull UUID requestId,
        @NotBlank @Size(max = NewEntry.MAX_NAME) String name) {

    /** 表示名の長さの上限（DB の CHECK と同じ）。 */
    static final int MAX_NAME = 30;
}
