import { useEffect, useId, useRef, useState } from "react";
import { Form, generatePath, Link, useActionData, useLoaderData, useNavigation } from "react-router";
import type { entryLoader, withdrawAction } from "../entries.ts";
import { Button } from "../Button.tsx";
import { readEntry } from "../entries.ts";
import { useRefreshEntries } from "../useRefreshEntries.ts";
import { RefreshEntries } from "../RefreshEntries.tsx";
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
  PlaceIcon,
  Spinner,
} from "../ui.tsx";

const STATUS_LOOK = {
  CONFIRMED: { heading: "参加確定", tone: "bg-confirmed-surface text-confirmed", Mark: CheckIcon },
  WAITLISTED: { heading: "キャンセル待ち", tone: "bg-wait-surface text-wait", Mark: HourglassIcon },
  WITHDRAWN: { heading: "辞退しました", tone: "bg-slate-100 text-slate-700", Mark: CrossIcon },
} as const;

/** 自分の申込を見る・取り消す（`/entries/:entryToken`。本人用の取り消しリンク）。 */
export default function EntryPage() {
  const action = useActionData<typeof withdrawAction>();
  const initial = useLoaderData<typeof entryLoader>();
  const update = useRefreshEntries(initial, initial.entry.token, readEntry);
  const { entry, event } = update.value;
  const look = STATUS_LOOK[entry.status];
  const link = new URL(generatePath(PATHS.entry, { entryToken: entry.token }), window.location.origin).href;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 px-5 py-6">
      <section aria-label="自分の申込" className="flex flex-col items-center gap-3 pt-4">
        <div className={`grid size-20 place-items-center rounded-full ${look.tone}`}>
          <look.Mark className="size-10" />
        </div>
        <div aria-live="polite" aria-atomic="true">
          <PageHeading
            key={action === null && entry.status === "WITHDRAWN" ? "withdrawn" : "entry"}
            title="自分の申込"
            className="flex flex-wrap items-baseline justify-center gap-2 text-xl font-bold"
          >
            {look.heading}
            {entry.status === "WAITLISTED" && (
              <span className="text-3xl text-wait tabular-nums">
                {entry.waitingNumber}
                <span className="ml-0.5 text-base">番目</span>
              </span>
            )}
          </PageHeading>
        </div>
        <p className="max-w-full break-words text-slate-700">{entry.name}</p>
      </section>

      <Link
        to={generatePath(PATHS.event, { eventId: event.id })}
        className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 motion-safe:active:scale-95"
      >
        <span className="sr-only">参加表:</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-bold break-words">{event.title}</span>
          <span className="flex items-center gap-2 text-sm text-slate-600">
            <CalendarIcon className="size-4 shrink-0 text-slate-400" />
            <time className="min-w-0 wrap-anywhere" dateTime={event.startsAt}>
              {formatStartsAt(event.startsAt)}
            </time>
          </span>
          <span className="flex items-center gap-2 text-sm text-slate-600">
            <PlaceIcon className="size-4 shrink-0 text-slate-400" />
            <span className="min-w-0 break-words">{event.place}</span>
          </span>
        </span>
        <ChevronIcon className="size-5 shrink-0 text-slate-400" />
      </Link>

      <RefreshEntries {...update} />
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
  const questionId = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (asking) {
      opened.current = true;
      cancel.current?.focus();
    } else if (opened.current) start.current?.focus();
  }, [asking]);
  const result = useActionData<typeof withdrawAction>();
  const busy = useNavigation().state !== "idle";
  const failure = result?.failure;

  if (!asking) {
    return (
      <Button ref={start} tone="secondary" onClick={() => setAsking(true)} className="mt-auto">
        <CrossIcon className="size-5" />
        辞退する
      </Button>
    );
  }
  return (
    <Form
      method="post"
      aria-labelledby={questionId}
      aria-busy={busy}
      className="mt-auto flex flex-col gap-3 rounded-2xl bg-danger-surface p-4"
    >
      <h2 id={questionId} className="text-center font-bold text-danger">
        辞退しますか？
      </h2>
      {failure !== undefined && <FailureNote failure={failure} />}
      <div className="flex flex-wrap gap-3">
        <Button ref={cancel} tone="secondary" disabled={busy} onClick={() => setAsking(false)} className="flex-auto">
          やめる
        </Button>
        <Button type="submit" tone="danger" busy={busy} className="flex-auto">
          {busy && <Spinner className="size-5" />}
          辞退する
        </Button>
      </div>
    </Form>
  );
}
