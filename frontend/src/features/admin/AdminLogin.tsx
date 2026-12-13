import { Lock, ShieldCheck } from "lucide-react";
import { type FormEvent, useState } from "react";
import { authorized, login, logout, SessionError } from "../identity/session";

export function AdminLogin({ onAccepted }: { onAccepted: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await login(String(fields.get("username")), String(fields.get("password")), true);
      try {
        await authorized("/api/users/admin/summary");
      } catch (failure) {
        if (failure instanceof SessionError && failure.status === 403) await logout();
        throw failure;
      }
      onAccepted();
    } catch (failure) {
      setError(failure instanceof SessionError && failure.status === 403
        ? "This account does not have administrator access."
        : failure instanceof SessionError && failure.status === 401
          ? "Check your username and password." : "Could not sign in. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <section className="admin-login-card">
    <div className="admin-login-badge" aria-hidden><ShieldCheck size={28} /></div>
    <h1>Administrator sign-in</h1>
    <p className="admin-login-sub">Sign in with an administrator account.</p>
    <form className="identity-form" onSubmit={event => void submit(event)}>
      <label>Username<input name="username" autoComplete="username" required maxLength={24} placeholder="admin" /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required placeholder="••••••••" /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      <button disabled={pending} className="admin-login-submit">
        <Lock size={16} aria-hidden />
        <span>{pending ? "Signing in…" : "Sign in"}</span>
      </button>
    </form>
  </section>;
}
