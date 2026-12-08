import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { validateText } from "./formText.ts";

const hints = {
  title: "題を前後の空白を除いて1〜100文字で入力してください。",
  startsAt: "日時を入力してください。",
  place: "場所を前後の空白を除いて1〜100文字で入力してください。",
  capacity: "定員を1〜999の整数で入力してください。",
  name: "表示名を前後の空白を除いて1〜30文字で入力してください。",
};

type Props = ComponentProps<"input"> & {
  name: keyof typeof hints;
  label: string;
  fields?: string[];
  limit?: number;
};

export function Field({ label, name, fields, limit, className = "", ...props }: Props) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [checked, setChecked] = useState<{ fields?: string[]; message: string }>();
  const error = fields?.includes(name) && fields !== checked?.fields ? hints[name] : checked?.message;

  useEffect(() => {
    if (fields?.[0] === name) ref.current?.focus();
  }, [fields, name]);
  return (
    <div className={`grid min-w-0 gap-1 ${className}`}>
      <label htmlFor={id} className="text-sm font-bold text-slate-700">
        {label}
      </label>
      <input
        {...props}
        required
        name={name}
        id={id}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + "-error" : undefined}
        onInvalid={(e) =>
          setChecked({
            fields,
            message: e.currentTarget.validity.customError ? e.currentTarget.validationMessage : hints[name],
          })
        }
        onChange={(e) => {
          const input = e.currentTarget;
          if (limit) validateText(input, limit);
          if (error)
            setChecked({
              fields,
              message: input.validity.valid ? "" : input.validity.customError ? input.validationMessage : hints[name],
            });
        }}
        className={`min-h-12 w-full min-w-0 rounded-xl border border-control-edge bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-focus aria-invalid:border-danger user-invalid:border-danger ${name === "title" ? "text-xl font-bold" : "text-base"}`}
      />
      {error && (
        <p id={id + "-error"} className="text-sm font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
