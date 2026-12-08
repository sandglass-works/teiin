package teiin.entry;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.List;

/** 参加表全体の人数と、申込順の1ページ。次のページは末尾の seq を after に渡す。 */
public record RosterPage(
        @Schema(requiredMode = RequiredMode.REQUIRED) int confirmedCount,
        @Schema(requiredMode = RequiredMode.REQUIRED) int waitlistedCount,
        @Schema(requiredMode = RequiredMode.REQUIRED) List<Row> entries,
        @Schema(requiredMode = RequiredMode.REQUIRED) boolean hasNext) {

    /** rank は辞退を除いた募集全体での順位（1始まり）。 */
    @Schema(name = "RosterRow")
    public record Row(
            @Schema(requiredMode = RequiredMode.REQUIRED) int seq,
            @Schema(requiredMode = RequiredMode.REQUIRED) String name,
            @Schema(requiredMode = RequiredMode.REQUIRED) int rank) {}
}
