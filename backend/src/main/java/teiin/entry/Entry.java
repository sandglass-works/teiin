package teiin.entry;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

/**
 * 本人に見せる申込。
 *
 * @param token 本人用の取り消しリンクに載る、推測されにくい値。参加表には出さない
 * @param waitingNumber キャンセル待ちの何番目か（1 から）。キャンセル待ちでなければ 0
 */
public record Entry(
        @Schema(requiredMode = RequiredMode.REQUIRED) String token,
        @Schema(requiredMode = RequiredMode.REQUIRED) String eventId,
        @Schema(requiredMode = RequiredMode.REQUIRED) String name,
        @Schema(requiredMode = RequiredMode.REQUIRED) EntryStatus status,
        @Schema(requiredMode = RequiredMode.REQUIRED) int waitingNumber) {}
