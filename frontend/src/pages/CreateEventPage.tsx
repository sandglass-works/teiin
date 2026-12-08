import { useState } from "react";
import { Form, useActionData, useNavigation } from "react-router";
import { Button } from "../Button.tsx";
import { newRequestId, type createEventAction } from "../events.ts";
import { EventFields } from "../EventFields.tsx";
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
        <EventFields fields={fields} />
        {result && "failure" in result && <FailureNote failure={result.failure} />}
        <Button type="submit" busy={busy} className="mt-2">
          {busy && <Spinner className="size-5" />}作る
        </Button>
      </Form>
    </main>
  );
}
