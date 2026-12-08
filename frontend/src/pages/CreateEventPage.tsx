import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import { Button } from "../Button.tsx";
import { newRequestId, type createEventAction } from "../events.ts";
import { Field } from "../Field.tsx";
import PageHeading from "../PageHeading.tsx";
import { FailureNote, Spinner } from "../ui.tsx";

export default function CreateEventPage() {
  const [requestId] = useState(newRequestId);
  const result = useActionData<typeof createEventAction>();
  const fields = result && "fields" in result ? result.fields : undefined;
  const busy = useNavigation().state !== "idle";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 p-6">
      <PageHeading title="募集を作る" className="text-2xl font-bold text-slate-900" />
      <Form method="post" className="flex flex-col gap-4">
        <input type="hidden" name="requestId" value={requestId} />
        <Field label="題" name="title" limit={100} autoComplete="off" fields={fields} />
        <Field label="日時（日本時間）" name="startsAt" type="datetime-local" fields={fields} />
        <Field label="場所" name="place" limit={100} fields={fields} />
        <Field
          label="定員（人）"
          name="capacity"
          type="number"
          min={1}
          max={999}
          inputMode="numeric"
          className="max-w-28"
          fields={fields}
        />
        {result && "failure" in result && <FailureNote failure={result.failure} />}
        <Button type="submit" busy={busy} className="mt-2">
          {busy && <Spinner className="size-5" />}作る
        </Button>
      </Form>
    </main>
  );
}
