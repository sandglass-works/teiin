import { Button } from "./Button.tsx";
import type { Failure } from "./failure.ts";
import { FailureNote, RetryIcon } from "./ui.tsx";

export function RefreshEntries({
  refresh,
  state,
  disabled,
}: {
  refresh: () => Promise<void>;
  state: "idle" | "loading" | Failure;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        tone="quiet"
        aria-disabled={disabled}
        aria-busy={state === "loading"}
        onClick={() => void refresh()}
        className="text-sm"
      >
        <RetryIcon className={`size-4 ${state === "loading" ? "motion-safe:animate-spin" : ""}`} />
        {state === "loading" ? "更新中" : "最新に更新"}
      </Button>
      {state !== "idle" && state !== "loading" && <FailureNote failure={state} />}
    </div>
  );
}
