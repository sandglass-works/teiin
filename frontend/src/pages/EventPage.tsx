import { useState } from "react";
import { Form, generatePath, Link, useActionData, useLoaderData, useNavigation } from "react-router";
import type { createEntryAction } from "../entries.ts";
import { savedEntryToken } from "../entries.ts";
import type { eventLoader } from "../events.ts";
import { formatStartsAt, newRequestId } from "../events.ts";
import { validateText } from "../formText.ts";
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

/** 参加表（`/events/:eventId`。募集リンク）。 */
export default function EventPage() {
  const { event, roster } = useLoaderData<typeof eventLoader>();
  const confirmed = roster.confirmed.length;
  const full = confirmed >= event.capacity;
  const link = new URL(generatePath(PATHS.event, { eventId: event.id }), window.location.origin).href;
  const mine = savedEntryToken(event.id);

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
        className={`flex flex-col gap-3 rounded-2xl border p-4 ${full ? "border-amber-200 bg-amber-50" : "border-sky-200 bg-sky-50"}`}
      >
        <div className="flex items-center justify-between gap-2">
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
            className={`h-full rounded-full ${full ? "bg-amber-600" : "bg-sky-600"}`}
            style={{ width: `${(confirmed / event.capacity) * 100}%` }}
          />
        </div>
        <EntryForm key={event.id} full={full} />
        {mine !== undefined && (
          <Link
            to={generatePath(PATHS.entry, { entryToken: mine })}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-700 active:scale-95"
          >
            <PersonIcon className="size-5 shrink-0" />
            <span className="flex-1">自分の申込</span>
            <ChevronIcon className="size-4 shrink-0" />
          </Link>
        )}
      </section>

      {confirmed > 0 && (
        <section aria-label="参加確定" className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 font-bold text-emerald-800">
            <CheckIcon className="size-5" />
            参加確定
          </h2>
          <Names label="参加確定" names={roster.confirmed} badge="bg-emerald-100 text-emerald-800" />
        </section>
      )}
      {roster.waitlisted.length > 0 && (
        <section aria-label="キャンセル待ち" className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 font-bold text-amber-800">
            <HourglassIcon className="size-5" />
            キャンセル待ち
            <span className="ml-auto text-sm tabular-nums">{roster.waitlisted.length} 人</span>
          </h2>
          <Names label="キャンセル待ち" names={roster.waitlisted} badge="bg-amber-100 text-amber-700" />
        </section>
      )}
    </main>
  );
}

/** 申込順の並び。番号は並びの中の順番（キャンセル待ちでは待ちの番号）。 */
function Names({ label, names, badge }: { label: string; names: string[]; badge: string }) {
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
          placeholder="表示名"
          required
          onChange={(e) => validateText(e.currentTarget, 30)}
          autoComplete="nickname"
          className="min-w-0 flex-1 rounded-xl border border-slate-400 bg-white px-3 py-3 text-base focus-visible:outline-2 focus-visible:outline-sky-700 user-invalid:border-rose-600"
        />
        <button
          type="submit"
          disabled={busy}
          className={`flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 font-bold text-white active:scale-95 disabled:bg-slate-600 ${full ? "bg-amber-800" : "bg-sky-700"}`}
        >
          {busy ? <Spinner className="size-5" /> : full && <HourglassIcon className="size-5" />}
          {full ? "キャンセル待ち" : "申し込む"}
        </button>
      </div>
      {failure !== undefined && <FailureNote failure={failure} />}
    </Form>
  );
}
