import { useRevalidator, useRouteError } from "react-router";
import { classify, FAILURE_LOOK } from "./failure.ts";
import PageHeading from "./PageHeading.tsx";
import { FailureIcon, RetryIcon } from "./ui.tsx";

/** ルートの読み込みで失敗したとき（パスが無い・API が失敗した・API に届かない）の画面。 */
export default function ErrorPage() {
  const failure = classify(useRouteError());
  const revalidator = useRevalidator();
  const retrying = revalidator.state !== "idle";
  const look = FAILURE_LOOK[failure];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 p-6">
      <div className={`grid size-20 place-items-center rounded-full ${look.tone}`}>
        <FailureIcon failure={failure} className="size-10" />
      </div>
      <PageHeading title={look.heading} className="text-xl font-bold" />
      {failure !== "not-found" && (
        <button
          type="button"
          aria-label="もう一度読み込む"
          disabled={retrying}
          onClick={() => void revalidator.revalidate()}
          className="grid size-14 place-items-center rounded-full bg-sky-600 text-white shadow active:scale-95 disabled:bg-slate-300"
        >
          <RetryIcon className={`size-7 ${retrying ? "animate-spin" : ""}`} />
        </button>
      )}
    </main>
  );
}
