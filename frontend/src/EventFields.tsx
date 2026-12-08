import type { components } from "./api/schema";
import { Field } from "./Field.tsx";

/** UTC の日時を datetime-local 用の日本時間に直す。 */
function localStartsAt(iso: string) {
  return new Date(Date.parse(iso) + 9 * 60 * 60 * 1000).toISOString().slice(0, -1);
}

export function EventFields({ event, fields }: { event?: components["schemas"]["Event"]; fields?: string[] }) {
  return (
    <>
      <Field label="題" name="title" limit={100} autoComplete="off" defaultValue={event?.title} fields={fields} />
      <Field
        label="日時（日本時間）"
        name="startsAt"
        type="datetime-local"
        step={event ? "any" : undefined}
        defaultValue={event && localStartsAt(event.startsAt)}
        fields={fields}
      />
      <Field label="場所" name="place" defaultValue={event?.place} limit={100} fields={fields} />
      <Field
        label="定員（人）"
        name="capacity"
        defaultValue={event?.capacity}
        type="number"
        min={1}
        max={999}
        inputMode="numeric"
        className="max-w-28"
        fields={fields}
      />
    </>
  );
}
