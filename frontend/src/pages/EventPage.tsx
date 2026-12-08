import { useState } from "react";
import { Form, generatePath, Link, useActionData, useLoaderData, useNavigation } from "react-router";
import type { createEntryAction } from "../entries.ts";
import { savedEntryToken } from "../entries.ts";
import type { eventLoader } from "../events.ts";
import { formatStartsAt, newRequestId } from "../events.ts";
import { PATHS } from "../paths.ts";
import {
  CalendarIcon,
  ChevronIcon,
  CopyLink,
  FailureNote,
  HourglassIcon,
  PeopleIcon,
  PersonIcon,
  PlaceIcon,
  Spinner,
} from "../ui.tsx";

/** 参加表（`/events/:eventId`。募集リンク）。 */
export default function EventPage() {
  const { event, roster } = useLoaderData<typeof eventLoader>();
  const confirmed = roster.confirmed.length;
  const full = confirmed >= event.capacity;
  const link = new URL(generatePath(PATHS.event, { eventId: event.id }), window.location.origin).href;
  const mine = savedEntryToken(event.id);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 p-6">
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold break-words">{event.title}</h1>
        <p className="flex items-center gap-2 text-slate-700">
          <CalendarIcon className="size-5 shrink-0 text-slate-400" />
          <time dateTime={event.startsAt}>{formatStartsAt(event.startsAt)}</time>
        </p>
        <p className="flex items-center gap-2 break-words text-slate-700">
          <PlaceIcon className="size-5 shrink-0 text-slate-400" />
          {event.place}
        </p>
      </header>

      {mine !== undefined && (
        <Link
          to={generatePath(PATHS.entry, { entryToken: mine })}
          className="flex items-center gap-3 rounded-2xl bg-sky-50 px-4 py-3 font-bold text-sky-700 active:scale-95"
        >
          <PersonIcon className="size-6 shrink-0" />
          <span className="flex-1">自分の申込</span>
          <ChevronIcon className="size-5 shrink-0" />
        </Link>
      )}

      <EntryForm full={full} />

      <section aria-label="参加枠" className="flex flex-col gap-3">
        <p className="flex items-center gap-2">
          <PeopleIcon className="size-6 text-sky-600" />
          <span className="text-4xl font-bold tabular-nums">{confirmed}</span>
          <span className="self-end pb-1 text-xl text-slate-400 tabular-nums">/{event.capacity}</span>
        </p>
        <div
          role="meter"
          aria-label="参加確定"
          aria-valuemin={0}
          aria-valuemax={event.capacity}
          aria-valuenow={confirmed}
          className="h-3 overflow-hidden rounded-full bg-slate-200"
        >
          <div className="h-full bg-sky-500" style={{ width: `${(confirmed / event.capacity) * 100}%` }} />
        </div>
        <Names label="参加確定" names={roster.confirmed} badge="bg-sky-100 text-sky-700" />
      </section>

      {roster.waitlisted.length > 0 && (
        <section aria-label="キャンセル待ち" className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-bold text-amber-600">
            <HourglassIcon className="size-6" />
            キャンセル待ち
            <span className="text-2xl tabular-nums">{roster.waitlisted.length}</span>
          </h2>
          <Names label="キャンセル待ち" names={roster.waitlisted} badge="bg-amber-100 text-amber-700" />
        </section>
      )}

      <CopyLink link={link} label="参加表のリンク" />
    </main>
  );
}

/** 申込順の並び。番号は並びの中の順番（キャンセル待ちでは待ちの番号）。 */
function Names({ label, names, badge }: { label: string; names: string[]; badge: string }) {
  if (names.length === 0) return null;
  return (
    <ol aria-label={label} className="flex flex-col">
      {names.map((name, i) => (
        // 同じ表示名の申込もあるので、並びの位置を鍵にする（並びは読み込みのたびに作り直す）。
        <li key={i} className="flex items-center gap-3 border-b border-slate-100 py-2">
          <span
            className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums ${badge}`}
          >
            {i + 1}
          </span>
          <span className="min-w-0 break-words">{name}</span>
        </li>
      ))}
    </ol>
  );
}

/** 表示名だけで申し込む。満員なら、押す前にキャンセル待ちになると分かる色と文言にする。 */
function EntryForm({ full }: { full: boolean }) {
  // 送信ごとの値。押し直しても、送り直しても、API は同じ申込を返す。
  const [requestId] = useState(newRequestId);
  const result = useActionData<typeof createEntryAction>();
  const busy = useNavigation().state !== "idle";
  const failure = result !== undefined && "failure" in result ? result.failure : undefined;

  return (
    <Form method="post" className="flex flex-col gap-3">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="flex gap-2">
        <input
          name="name"
          aria-label="表示名"
          placeholder="名前"
          required
          maxLength={30}
          autoComplete="nickname"
          className="min-w-0 flex-1 rounded-full border border-slate-300 bg-white px-4 py-3 text-base focus:border-sky-500 focus:outline-none user-invalid:border-rose-500"
        />
        <button
          type="submit"
          disabled={busy}
          className={`flex h-12 shrink-0 items-center justify-center gap-2 rounded-full px-5 font-bold text-white shadow active:scale-95 disabled:bg-slate-300 ${full ? "bg-amber-500" : "bg-sky-600"}`}
        >
          {busy ? <Spinner className="size-5" /> : full && <HourglassIcon className="size-5" />}
          {full ? "キャンセル待ち" : "申し込む"}
        </button>
      </div>
      {failure !== undefined && <FailureNote failure={failure} />}
    </Form>
  );
}
