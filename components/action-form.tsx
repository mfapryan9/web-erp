"use client";

import { useActionState } from "react";

type State = { ok?: string; error?: string; at?: number };
type Action = (prev: State, fd: FormData) => Promise<State>;

/**
 * Form yang memanggil server action dan menampilkan hasilnya di bawah tombol.
 * variant "inline" dipakai untuk tombol aksi kecil di dalam tabel.
 */
export function ActionForm({
  action,
  submit,
  children,
  variant = "block",
  tone = "primary",
  className = "",
  confirm,
}: {
  action: Action;
  submit: string;
  children?: React.ReactNode;
  variant?: "block" | "inline";
  tone?: "primary" | "default" | "danger";
  className?: string;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const btn = tone === "primary" ? "btn btn-primary" : tone === "danger" ? "btn btn-danger" : "btn";

  return (
    <form
      action={formAction}
      className={variant === "inline" ? `inline-flex flex-wrap items-center gap-2 ${className}` : `space-y-3 ${className}`}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div className={variant === "inline" ? "contents" : "flex flex-wrap items-center gap-3 pt-1"}>
        <button type="submit" className={`${btn} ${variant === "inline" ? "btn-sm" : ""}`} disabled={pending}>
          {pending ? "Memproses…" : submit}
        </button>
        {state.error && <p className="msg-err" role="alert">{state.error}</p>}
        {state.ok && !state.error && <p className="msg-ok" role="status">{state.ok}</p>}
      </div>
    </form>
  );
}
