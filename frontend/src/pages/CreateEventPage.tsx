import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import type { createEventAction } from "../events.ts";
import { newRequestId } from "../events.ts";
import { FAILURE_LOOK } from "../failure.ts";
import { validateText } from "../formText.ts";
import PageHeading from "../PageHeading.tsx";
import { CalendarIcon, FailureIcon, PeopleIcon, PlaceIcon, Spinner } from "../ui.tsx";

const FIELD =
  "min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base focus:border-sky-500 focus:outline-none user-invalid:border-rose-500";

/** 募集を作る（`/`）。作れたら参加表へ移る。 */
export default function CreateEventPage() {
  // 送信ごとの値。押し直しても、送り直しても、API は同じ募集を返す。
  const [requestId] = useState(newRequestId);
  const result = useActionData<typeof createEventAction>();
  const busy = useNavigation().state !== "idle";
  const failure = result !== undefined && "failure" in result ? result.failure : undefined;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 p-6">
      <PageHeading title="募集を作る" className="text-sm font-bold tracking-tight text-slate-400" />
      <Form method="post" className="flex flex-col gap-4">
        <input type="hidden" name="requestId" value={requestId} />
        <input
          name="title"
          aria-label="題"
          placeholder="題"
          required
          onChange={(e) => validateText(e.currentTarget, 100)}
          autoComplete="off"
          className="border-b-2 border-slate-300 bg-transparent py-2 text-2xl font-bold focus:border-sky-500 focus:outline-none user-invalid:border-rose-500"
        />
        <label className="flex items-center gap-3">
          <CalendarIcon className="size-6 shrink-0 text-slate-400" />
          <input type="datetime-local" name="startsAt" aria-label="日時" required className={FIELD} />
        </label>
        <label className="flex items-center gap-3">
          <PlaceIcon className="size-6 shrink-0 text-slate-400" />
          <input
            name="place"
            aria-label="場所"
            placeholder="場所"
            required
            onChange={(e) => validateText(e.currentTarget, 100)}
            className={FIELD}
          />
        </label>
        <label className="flex items-center gap-3">
          <PeopleIcon className="size-6 shrink-0 text-slate-400" />
          <input
            type="number"
            name="capacity"
            aria-label="定員"
            required
            min={1}
            max={999}
            inputMode="numeric"
            className={`${FIELD} max-w-24 flex-none text-right`}
          />
          <span className="text-slate-500">人</span>
        </label>

        {failure !== undefined && (
          <p
            role="alert"
            className={`flex items-center gap-2 rounded-lg px-3 py-2 font-bold ${FAILURE_LOOK[failure].tone}`}
          >
            <FailureIcon failure={failure} className="size-5 shrink-0" />
            {FAILURE_LOOK[failure].heading}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-2 flex h-14 items-center justify-center gap-2 rounded-full bg-sky-600 text-lg font-bold text-white shadow active:scale-95 disabled:bg-slate-300"
        >
          {busy && <Spinner className="size-5" />}
          作る
        </button>
      </Form>
    </main>
  );
}
