import { useId, useRef, useState, type ReactNode } from "react";
import { FAILURE_LOOK, type Failure } from "./failure.ts";

/** 線で描くアイコン（24×24）。読み上げには出さない（意味はボタンや欄の名前で持つ）。 */
export function Icon({ className, children }: { className: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

const FAILURE_PATHS: Record<Failure, ReactNode> = {
  // 虫めがね
  "not-found": (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  // 斜線の入った電波
  offline: (
    <>
      <path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" />
      <circle cx="12" cy="19.5" r="0.5" />
      <path d="m3 3 18 18" />
    </>
  ),
  // 三角の注意
  broken: (
    <>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
};

export function FailureIcon({ failure, className }: { failure: Failure; className: string }) {
  return <Icon className={className}>{FAILURE_PATHS[failure]}</Icon>;
}

/** 回る矢印（やり直し）。 */
export function RetryIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </Icon>
  );
}

/** カレンダー（日時）。 */
export function CalendarIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Icon>
  );
}

/** ピン（場所）。 */
export function PlaceIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" />
      <circle cx="12" cy="9" r="2.5" />
    </Icon>
  );
}

/** 人の並び（定員・参加者）。 */
export function PeopleIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    </Icon>
  );
}

/** 鎖（リンク）。 */
export function LinkIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </Icon>
  );
}

/** 重なった2枚の紙（写す）。 */
export function CopyIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <rect x="8" y="8" width="13" height="13" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </Icon>
  );
}

function LockIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </Icon>
  );
}

/** 済みの印。 */
export function CheckIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="m4 12.5 5 5L20 6.5" />
    </Icon>
  );
}

/** 砂時計（キャンセル待ち）。 */
export function HourglassIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="M6 3h12M6 21h12M7 3v4l5 5 5-5V3M7 21v-4l5-5 5 5v4" />
    </Icon>
  );
}

/** ばつ（辞退）。 */
export function CrossIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

/** 1人（自分の申込）。 */
export function PersonIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </Icon>
  );
}

/** 右向きの山形（進む先がある）。 */
export function ChevronIcon({ className }: { className: string }) {
  return (
    <Icon className={className}>
      <path d="m9 5 7 7-7 7" />
    </Icon>
  );
}

/** リンクと、それを写すボタン。写せない環境（http で開いたときなど）でも、欄から選んで写せる。 */
export function CopyLink({ link, kind }: { link: string; kind: "event" | "entry" }) {
  const privateLink = kind === "entry";
  const label = privateLink ? "本人用の取り消しリンク" : "募集リンク";
  const LinkMark = privateLink ? LockIcon : LinkIcon;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const copy = async () => {
    setState("copying");
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      input.current?.focus();
      input.current?.select();
      setState("failed");
    }
  };
  const { Mark, tone, message } = {
    idle: { Mark: CopyIcon, tone: "bg-white text-slate-700", message: "" },
    copying: { Mark: Spinner, tone: "bg-slate-100 text-slate-600", message: "コピー中" },
    copied: { Mark: CheckIcon, tone: "bg-emerald-100 text-emerald-800", message: "コピーしました" },
    failed: { Mark: RetryIcon, tone: "bg-rose-50 text-rose-700", message: "選択したリンクをコピーしてください" },
  }[state];

  return (
    <div className={privateLink ? "rounded-2xl border border-slate-300 bg-slate-50 p-4" : ""}>
      <div className="flex items-center gap-3">
        <LinkMark className="size-5 shrink-0 text-slate-600" />
        <div className="flex min-w-0 flex-1 flex-col">
          <label htmlFor={id} className="text-sm font-bold text-slate-800">
            {label}
          </label>
          <input
            id={id}
            ref={input}
            readOnly
            value={link}
            aria-describedby={privateLink ? `${id}-notice` : undefined}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full truncate rounded-sm bg-transparent py-1 text-sm text-slate-600 focus-visible:outline-2 focus-visible:outline-sky-700"
          />
        </div>
        <button
          type="button"
          onClick={copy}
          disabled={state === "copying"}
          aria-label={`${label}をコピー`}
          className={`grid size-11 shrink-0 place-items-center rounded-xl border border-current/25 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 ${tone}`}
        >
          <Mark className="size-5" />
        </button>
      </div>
      {privateLink && (
        <p id={`${id}-notice`} className="mt-2 text-sm text-slate-700">
          他の人には共有しないでください。
        </p>
      )}
      <p role="status" className={state === "failed" ? "mt-2 text-sm font-bold text-rose-700" : "sr-only"}>
        {message}
      </p>
    </div>
  );
}

/** その場に出す失敗（送信がうまくいかなかったとき）。 */
export function FailureNote({ failure }: { failure: Failure }) {
  return (
    <p role="alert" className={`flex items-center gap-2 rounded-lg px-3 py-2 font-bold ${FAILURE_LOOK[failure].tone}`}>
      <FailureIcon failure={failure} className="size-5 shrink-0" />
      {FAILURE_LOOK[failure].heading}
    </p>
  );
}

/** 処理中の輪。 */
export function Spinner({ className }: { className: string }) {
  return (
    <Icon className={`animate-spin ${className}`}>
      <path d="M21 12a9 9 0 1 1-9-9" />
    </Icon>
  );
}
