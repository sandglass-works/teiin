import { useRevalidator, useRouteError } from "react-router";
import { classify, FAILURE_LOOK } from "./failure.ts";
import { Button } from "./Button.tsx";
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
      {failure === "not-found" ? (
        <p>受け取ったリンクを確認してください。</p>
      ) : (
        <Button busy={retrying} onClick={() => void revalidator.revalidate()}>
          <RetryIcon className={`size-7 ${retrying ? "motion-safe:animate-spin" : ""}`} />
          もう一度読み込む
        </Button>
      )}
    </main>
  );
}
