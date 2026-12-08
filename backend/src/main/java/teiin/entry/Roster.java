package teiin.entry;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.List;

/**
 * 参加表に出す申込の並び。表示名だけを申込順に持つ（取り消しリンクの値は出さない）。
 *
 * @param confirmed 参加確定
 * @param waitlisted キャンセル待ち。並びの順が待ちの番号
 */
public record Roster(
        @Schema(requiredMode = RequiredMode.REQUIRED) List<String> confirmed,
        @Schema(requiredMode = RequiredMode.REQUIRED) List<String> waitlisted) {}
