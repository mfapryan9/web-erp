"use client";

import { useActionState } from "react";
import { login } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="lbl">Username</span>
        <input name="username" className="inp" autoComplete="username" required autoFocus />
      </label>
      <label className="block">
        <span className="lbl">Password</span>
        <input name="password" type="password" className="inp" autoComplete="current-password" required />
      </label>
      {state.error && <p className="msg-err" role="alert">{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>
        {pending ? "Memeriksa…" : "Masuk"}
      </button>
    </form>
  );
}
