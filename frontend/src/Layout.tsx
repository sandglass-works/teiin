import { Outlet, useNavigation } from "react-router";
import { Spinner } from "./ui.tsx";

/** 全ページの枠。ページの読み込み中は上端に帯を出す。 */
export default function Layout() {
  const loading = useNavigation().state !== "idle";
  return (
    <>
      <LoadingBar hidden={!loading} />
      <Outlet />
    </>
  );
}

/** 開いた直後、最初のページの読み込みを待つ間（リンクから参加表を開いたときなど）。 */
export function FirstLoad() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <p role="status" className="flex items-center gap-3 font-bold text-action">
        <Spinner className="size-6" />
        読み込み中
      </p>
    </main>
  );
}

function LoadingBar({ hidden }: { hidden: boolean }) {
  return (
    <div
      role="progressbar"
      aria-label="読み込み中"
      hidden={hidden}
      className="fixed inset-x-0 top-0 h-1 motion-safe:animate-pulse bg-action"
    />
  );
}
