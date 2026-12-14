"use client";

import { useActionState, useId, useRef } from "react";

type State = { ok?: string; error?: string; at?: number };
type Action = (prev: State, fd: FormData) => Promise<State>;

/**
 * Form yang memanggil server action dan menampilkan hasilnya di bawah tombol.
 * variant "inline" dipakai untuk tombol aksi kecil di dalam tabel.
 * `confirm` membuka ConfirmDialog (design.md §12.1) sebelum aksi yang tidak bisa dibatalkan.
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
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmed = useRef(false);
  const titleId = useId();
  const btn = tone === "primary" ? "btn btn-primary" : tone === "danger" ? "btn btn-danger" : "btn";

  return (
    <form
      action={formAction}
      className={variant === "inline" ? `inline-flex flex-wrap items-center gap-2 ${className}` : `space-y-4 ${className}`}
      onSubmit={(e) => {
        if (!confirm || confirmed.current) {
          confirmed.current = false;
          return;
        }
        e.preventDefault();
        dialog.current?.showModal();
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
      {confirm && (
        <dialog
          ref={dialog}
          aria-labelledby={titleId}
          className="m-auto w-[420px] max-w-[calc(100vw-32px)] rounded-[20px] border border-line bg-panel p-6 text-ink shadow-[var(--shadow-popover)] backdrop:bg-forest/45"
        >
          <h2 id={titleId} className="text-[18px] leading-[26px] font-medium">Konfirmasi tindakan</h2>
          <p className="mt-2 text-[14px] text-muted">{confirm}</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => dialog.current?.close()} autoFocus>
              Batal
            </button>
            <button
              type="button"
              className={tone === "danger" ? "btn border-bad bg-bad text-white hover:bg-bad/90" : "btn btn-primary"}
              onClick={(e) => {
                dialog.current?.close();
                confirmed.current = true;
                e.currentTarget.form?.requestSubmit();
              }}
            >
              {submit}
            </button>
          </div>
        </dialog>
      )}
    </form>
  );
}
