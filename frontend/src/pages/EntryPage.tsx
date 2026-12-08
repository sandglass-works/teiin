import { useState } from "react";
import { Form, generatePath, Link, useActionData, useLoaderData, useNavigation } from "react-router";
import type { entryLoader, withdrawAction } from "../entries.ts";
import { formatStartsAt } from "../events.ts";
import PageHeading from "../PageHeading.tsx";
import { PATHS } from "../paths.ts";
import {
  CalendarIcon,
  CheckIcon,
  ChevronIcon,
  CopyLink,
  CrossIcon,
  FailureNote,
  HourglassIcon,
  PeopleIcon,
  PlaceIcon,
  Spinner,
} from "../ui.tsx";

const STATUS_LOOK = {
  CONFIRMED: { heading: "参加確定", tone: "bg-emerald-100 text-emerald-800", Mark: CheckIcon },
  WAITLISTED: { heading: "キャンセル待ち", tone: "bg-amber-100 text-amber-800", Mark: HourglassIcon },
  WITHDRAWN: { heading: "辞退しました", tone: "bg-slate-100 text-slate-700", Mark: CrossIcon },
} as const;

/** 自分の申込を見る・取り消す（`/entries/:entryToken`。本人用の取り消しリンク）。 */
export default function EntryPage() {
  const { entry, event } = useLoaderData<typeof entryLoader>();
  const look = STATUS_LOOK[entry.status];
  const link = new URL(generatePath(PATHS.entry, { entryToken: entry.token }), window.location.origin).href;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 p-6">
      <section aria-label="自分の申込" className="flex flex-col items-center gap-3 pt-4">
        <div className={`grid size-20 place-items-center rounded-full ${look.tone}`}>
          <look.Mark className="size-10" />
        </div>
        <PageHeading title="自分の申込" className="flex items-baseline gap-2 text-xl font-bold">
          {look.heading}
          {entry.status === "WAITLISTED" && (
            <span className="text-3xl text-amber-800 tabular-nums">
              {entry.waitingNumber}
              <span className="ml-0.5 text-base">番目</span>
            </span>
          )}
        </PageHeading>
        <p className="max-w-full break-words text-slate-700">{entry.name}</p>
      </section>

      <Link
        to={generatePath(PATHS.event, { eventId: event.id })}
        aria-label={`参加表: ${event.title}`}
        className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 active:scale-95"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-bold break-words">{event.title}</span>
          <span className="flex items-center gap-2 text-sm text-slate-600">
            <CalendarIcon className="size-4 shrink-0 text-slate-400" />
            <time dateTime={event.startsAt}>{formatStartsAt(event.startsAt)}</time>
          </span>
          <span className="flex items-center gap-2 text-sm text-slate-600">
            <PlaceIcon className="size-4 shrink-0 text-slate-400" />
            <span className="min-w-0 break-words">{event.place}</span>
          </span>
        </span>
        <PeopleIcon className="size-5 shrink-0 text-sky-600" />
        <ChevronIcon className="size-5 shrink-0 text-slate-400" />
      </Link>

      {entry.status !== "WITHDRAWN" && (
        <>
          <CopyLink key={link} link={link} kind="entry" />
          <Withdraw />
        </>
      )}
    </main>
  );
}

/** 辞退は元に戻せないので、2 回押して送る（1 回目で確かめ、2 回目で送る）。 */
function Withdraw() {
  const [asking, setAsking] = useState(false);
  const result = useActionData<typeof withdrawAction>();
  const busy = useNavigation().state !== "idle";
  const failure = result?.failure;

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="mt-auto flex h-12 items-center justify-center gap-2 rounded-full border border-rose-300 font-bold text-rose-600 active:scale-95"
      >
        <CrossIcon className="size-5" />
        辞退する
      </button>
    );
  }
  return (
    <Form method="post" className="mt-auto flex flex-col gap-3 rounded-2xl bg-rose-50 p-4">
      <p className="text-center font-bold text-rose-700">辞退しますか？</p>
      {failure !== undefined && <FailureNote failure={failure} />}
      <div className="flex gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => setAsking(false)}
          className="h-12 flex-1 rounded-full border border-slate-300 bg-white font-bold text-slate-600 active:scale-95"
        >
          やめる
        </button>
        <button
          type="submit"
          disabled={busy}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 font-bold text-white shadow active:scale-95 disabled:bg-slate-300"
        >
          {busy && <Spinner className="size-5" />}
          辞退する
        </button>
      </div>
    </Form>
  );
}
