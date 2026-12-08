import {
  Form,
  generatePath,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  useSearchParams,
} from "react-router";
import { Button } from "../Button.tsx";
import { EventFields } from "../EventFields.tsx";
import { formatStartsAt, type manageAction, type manageLoader } from "../events.ts";
import PageHeading from "../PageHeading.tsx";
import { PATHS } from "../paths.ts";
import { CalendarIcon, CopyLink, FailureNote, PeopleIcon, PlaceIcon, Spinner } from "../ui.tsx";

const linkButton =
  "flex min-h-12 items-center justify-center rounded-xl border border-control-edge bg-white px-3 font-bold text-action focus-visible:outline-2 focus-visible:outline-focus";

export default function ManagePage() {
  const event = useLoaderData<typeof manageLoader>();
  const result = useActionData<typeof manageAction>();
  const { organizerToken = "" } = useParams();
  const [query] = useSearchParams();
  const busy = useNavigation().state !== "idle";
  const managePath = generatePath(PATHS.manage, { organizerToken });
  const eventPath = generatePath(PATHS.event, { eventId: event.id });
  const failure = result && "failure" in result && <FailureNote failure={result.failure} />;

  if (query.has("edit")) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 p-6">
        <PageHeading key="edit" title="募集を編集" className="text-2xl font-bold" />
        <Form method="post" className="grid gap-4">
          <input type="hidden" name="intent" value="edit" />
          <EventFields key={event.id} event={event} fields={result && "fields" in result ? result.fields : undefined} />
          {failure}
          <Button type="submit" busy={busy}>
            {busy && <Spinner className="size-5" />}変更を保存
          </Button>
          <Link to={managePath} className={linkButton}>
            編集をやめる
          </Link>
        </Form>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 py-8 text-slate-900">
      <PageHeading key="manage" title="幹事用の募集管理" className="text-2xl font-bold" />
      <section className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 p-4">
        <p
          role="status"
          className={`w-fit rounded-full px-3 py-1 text-sm font-bold ${event.closed ? "bg-slate-100 text-slate-700" : "bg-confirmed-surface text-confirmed"}`}
        >
          {event.closed ? "締切済み" : "募集中"}
        </p>
        <h2 className="text-2xl font-bold break-words">{event.title}</h2>
        <p className="flex items-center gap-2">
          <CalendarIcon className="size-5 shrink-0" />
          <time className="min-w-0 wrap-anywhere" dateTime={event.startsAt}>
            {formatStartsAt(event.startsAt)}
          </time>
        </p>
        <p className="flex items-center gap-2">
          <PlaceIcon className="size-5 shrink-0" />
          <span className="min-w-0 break-words">{event.place}</span>
        </p>
        <p className="flex items-center gap-2">
          <PeopleIcon className="size-5 shrink-0" />
          定員 {event.capacity} 人
        </p>
        <Link to="?edit" className={linkButton}>
          募集を編集
        </Link>
      </section>
      <CopyLink key={managePath} kind="organizer" link={new URL(managePath, window.location.origin).href} />
      <section className="grid gap-3">
        <CopyLink key={eventPath} kind="event" link={new URL(eventPath, window.location.origin).href} />
        <Link to={eventPath} className={linkButton}>
          参加表を開く
        </Link>
      </section>
      {!event.closed && (
        <Form
          method="post"
          className="grid gap-2"
          onSubmit={(e) => {
            if (!window.confirm("募集を締めますか？ 締切後は新しい申込を受け付けません。")) e.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="close" />
          {failure}
          <Button type="submit" tone="secondary" busy={busy}>
            {busy && <Spinner className="size-5" />}募集を締める
          </Button>
        </Form>
      )}
    </main>
  );
}
