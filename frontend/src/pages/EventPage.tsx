import { useEffect, useRef, useState } from "react";
import { Form, generatePath, Link, useActionData, useLoaderData, useNavigation } from "react-router";
import type { components } from "../api/schema";
import type { createEntryAction } from "../entries.ts";
import { savedEntries } from "../savedEntries.ts";
import { useRefreshEntries } from "../useRefreshEntries.ts";
import { RefreshEntries } from "../RefreshEntries.tsx";
import type { eventLoader } from "../events.ts";
import { formatStartsAt, newRequestId, readEvent } from "../events.ts";
import { Field } from "../Field.tsx";
import { Button } from "../Button.tsx";
import PageHeading from "../PageHeading.tsx";
import { PATHS } from "../paths.ts";
import {
  CalendarIcon,
  CheckIcon,
  ChevronIcon,
  CopyLink,
  FailureNote,
  HourglassIcon,
  PeopleIcon,
  PersonIcon,
  PlaceIcon,
  Spinner,
} from "../ui.tsx";

type EventView = Awaited<ReturnType<typeof eventLoader>>;

const refreshPage = (id: string, signal: AbortSignal, current: EventView) => readEvent(id, signal, current.cursors);

/** 参加表（`/events/:eventId`。募集リンク）。 */
export default function EventPage() {
  const initial = useLoaderData<typeof eventLoader>();
  const update = useRefreshEntries(initial, initial.event.id, refreshPage);
  const { event, roster, cursors } = update.value;
  const confirmed = roster.confirmedCount;
  const confirmedRows = roster.entries.filter((row) => row.rank <= confirmed);
  const waitingRows = roster.entries.filter((row) => row.rank > confirmed);
  const last = roster.entries.at(-1);
  const rosterRegion = useRef<HTMLElement>(null);
  const requestedPage = useRef<number[] | null>(null);
  const showPage = (next: number[]) => {
    requestedPage.current = next;
    void update.refresh((id, signal) => readEvent(id, signal, next));
  };
  useEffect(() => {
    if (cursors === requestedPage.current) {
      rosterRegion.current?.focus();
      requestedPage.current = null;
    }
  }, [cursors]);
  const full = confirmed >= event.capacity;
  const link = new URL(generatePath(PATHS.event, { eventId: event.id }), window.location.origin).href;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 py-8 text-slate-900">
      <header className="flex flex-col gap-2">
        <PageHeading title={`${event.title}の参加表`} className="mb-2 text-3xl leading-tight font-bold break-words">
          {event.title}
        </PageHeading>
        <p className="flex items-center gap-2 text-slate-700">
          <CalendarIcon className="size-5 shrink-0 text-slate-400" />
          <time dateTime={event.startsAt}>{formatStartsAt(event.startsAt)}</time>
        </p>
        <p className="flex items-center gap-2 text-slate-700">
          <PlaceIcon className="size-5 shrink-0 text-slate-400" />
          <span className="min-w-0 break-words">{event.place}</span>
        </p>
        <div className="mt-2 border-t border-slate-200 pt-3">
          <CopyLink key={link} link={link} kind="event" />
        </div>
      </header>

      <section
        aria-label="参加枠"
        className={`flex flex-col gap-3 rounded-2xl border p-4 ${full ? "border-amber-200 bg-wait-surface" : "border-sky-200 bg-sky-50"}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold">
            <PeopleIcon className="size-5" />
            参加枠
          </h2>
          <p className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-4xl leading-none font-bold">{confirmed}</span>
            <span className="text-lg text-slate-600">/ {event.capacity} 人</span>
          </p>
        </div>
        <div
          role="meter"
          aria-label="参加確定"
          aria-valuemin={0}
          aria-valuemax={event.capacity}
          aria-valuenow={confirmed}
          aria-valuetext={`定員${event.capacity}人中${confirmed}人`}
          className="h-2 overflow-hidden rounded-full bg-slate-200"
        >
          <div
            className={`h-full rounded-full ${full ? "bg-wait" : "bg-action"}`}
            style={{ width: `${(confirmed / event.capacity) * 100}%` }}
          />
        </div>
        {event.closed && <p className="font-bold text-slate-700">締切済み</p>}
        <EntryAccess key={event.id} eventId={event.id} full={full} closed={event.closed} />
        <RefreshEntries {...update} />
      </section>

      {(roster.entries.length > 0 || cursors.length > 0) && (
        <section ref={rosterRegion} tabIndex={-1} aria-label="名簿" className="flex flex-col gap-6">
          {confirmedRows.length > 0 && (
            <section aria-label="参加確定" className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 font-bold text-confirmed">
                <CheckIcon className="size-5" />
                参加確定
              </h2>
              <Names label="参加確定" rows={confirmedRows} offset={0} badge="bg-confirmed-surface text-confirmed" />
            </section>
          )}
          {roster.waitlistedCount > 0 && (
            <section aria-label="キャンセル待ち" className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 font-bold text-wait">
                <HourglassIcon className="size-5" />
                キャンセル待ち
                <span className="ml-auto text-sm tabular-nums">{roster.waitlistedCount} 人</span>
              </h2>
              {waitingRows.length > 0 && (
                <Names label="キャンセル待ち" rows={waitingRows} offset={confirmed} badge="bg-wait-surface text-wait" />
              )}
            </section>
          )}
          {(cursors.length > 0 || roster.hasNext) && (
            <nav aria-label="名簿のページ" className="flex justify-between gap-3">
              <Button
                tone="secondary"
                disabled={update.disabled || cursors.length === 0}
                onClick={() => showPage(cursors.slice(0, -1))}
              >
                前へ
              </Button>
              <Button
                tone="secondary"
                disabled={update.disabled || !roster.hasNext || !last}
                onClick={() => last && showPage([...cursors, last.seq])}
              >
                次へ
              </Button>
            </nav>
          )}
        </section>
      )}
    </main>
  );
}

/** 申込順の並び。番号は並びの中の順番（キャンセル待ちでは待ちの番号）。 */
function Names({
  label,
  rows,
  offset,
  badge,
}: {
  label: string;
  rows: components["schemas"]["RosterPage"]["entries"];
  offset: number;
  badge: string;
}) {
  return (
    <ol start={(rows[0]?.rank ?? 1) - offset} aria-label={label} className="flex flex-col">
      {rows.map(({ name, seq, rank }) => (
        <li key={seq} className="flex items-center gap-3 border-b border-slate-100 py-2">
          <span
            className={`grid min-h-7 min-w-7 shrink-0 place-items-center rounded-full px-1 text-sm font-bold tabular-nums ${badge}`}
          >
            {rank - offset}
          </span>
          <span className="min-w-0 break-words">{name}</span>
        </li>
      ))}
    </ol>
  );
}

function EntryAccess({ eventId, full, closed }: { eventId: string; full: boolean; closed: boolean }) {
  const [mine, setMine] = useState(() => savedEntries(eventId));
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const sync = () => setMine(savedEntries(eventId));
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [eventId]);
  if (mine.length === 0) return closed ? null : <EntryForm full={full} />;
  return (
    <section aria-label="この端末の申込" className="grid gap-2">
      {mine.map(({ token, name }, i) => (
        <Link
          key={token}
          to={generatePath(PATHS.entry, { entryToken: token })}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-400 bg-white px-3 font-bold text-slate-700 motion-safe:active:scale-95"
        >
          <PersonIcon className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">
            自分の申込{mine.length > 1 && ` ${i + 1}${name ? `（${name}）` : ""}`}
          </span>
          <ChevronIcon className="size-4 shrink-0" />
        </Link>
      ))}
      {!closed && (
        <Button tone="quiet" aria-expanded={adding} onClick={() => setAdding(!adding)} className="underline">
          {adding ? "追加をやめる" : "別の参加者を申し込む"}
        </Button>
      )}
      {!closed && adding && <EntryForm full={full} />}
    </section>
  );
}

/** 表示名だけで申し込む。満員なら、押す前にキャンセル待ちになると分かる色と文言にする。 */
function EntryForm({ full }: { full: boolean }) {
  // 送信ごとの値。押し直しても、送り直しても、API は同じ申込を返す。
  const [requestId] = useState(newRequestId);
  const result = useActionData<typeof createEntryAction>();
  const busy = useNavigation().state !== "idle";
  const failure = result && "failure" in result ? result.failure : undefined;

  return (
    <Form method="post" className="flex flex-col gap-3">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="flex flex-wrap gap-2">
        <Field
          name="name"
          label="表示名"
          limit={30}
          autoComplete="nickname"
          className="flex-[1_1_9rem]"
          fields={result && "fields" in result ? result.fields : undefined}
        />
        <Button
          type="submit"
          busy={busy}
          tone={full ? "waitlist" : "primary"}
          className="max-w-full flex-auto self-end"
        >
          {busy ? <Spinner className="size-5" /> : full && <HourglassIcon className="size-5" />}
          {full ? "キャンセル待ち" : "申し込む"}
        </Button>
      </div>
      {failure !== undefined && <FailureNote failure={failure} />}
    </Form>
  );
}
