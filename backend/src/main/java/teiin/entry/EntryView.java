package teiin.entry;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import teiin.event.Event;

/** 本人用画面の初回表示に必要な申込と募集。 */
public record EntryView(
        @Schema(requiredMode = RequiredMode.REQUIRED) Entry entry,
        @Schema(requiredMode = RequiredMode.REQUIRED) Event event) {}
