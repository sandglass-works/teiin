package teiin.event;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.time.Instant;

/**
 * 募集。参加表に出す中身。
 *
 * @param id 参加表のリンク（募集リンク）に載る、推測されにくい値
 * @param startsAt 始まる日時（UTC。画面が日本時間へ直して出す）
 */
public record Event(
        @Schema(requiredMode = RequiredMode.REQUIRED) String id,
        @Schema(requiredMode = RequiredMode.REQUIRED) String title,
        @Schema(requiredMode = RequiredMode.REQUIRED) Instant startsAt,
        @Schema(requiredMode = RequiredMode.REQUIRED) String place,
        @Schema(requiredMode = RequiredMode.REQUIRED) int capacity,
        @Schema(requiredMode = RequiredMode.REQUIRED) boolean closed) {}
