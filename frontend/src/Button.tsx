import type { ComponentProps } from "react";

const tones = {
  primary: "bg-action text-white",
  waitlist: "bg-wait text-white",
  danger: "bg-danger text-white",
  secondary: "border border-control-edge bg-white text-slate-800",
  quiet: "text-action",
  success: "border border-confirmed bg-confirmed-surface text-confirmed",
  failed: "border border-danger bg-danger-surface text-danger",
};

type Props = ComponentProps<"button"> & { tone?: keyof typeof tones; busy?: boolean } & (
    { icon: true; "aria-label": string } | { icon?: false }
  );

export function Button({
  icon,
  tone = "primary",
  busy = false,
  disabled,
  type = "button",
  className = "",
  ...props
}: Props) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || props["aria-busy"]}
      className={`inline-flex min-w-0 items-center justify-center gap-2 rounded-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-safe:active:scale-95 disabled:bg-slate-200 disabled:text-slate-700 ${icon ? "size-11 shrink-0" : "min-h-12 px-3"} ${tones[tone]} ${className}`}
    />
  );
}
