import { type FormEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { AuthCard, PasswordField } from "./AuthCard";
import { type PublicProfile, registerAccount, RegistrationError } from "./registration";

export function RegisterScreen() {
  const [account, setAccount] = useState<PublicProfile | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const requestInFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current) return;

    const data = new FormData(event.currentTarget);
    const password = String(data.get("password"));
    if (new TextEncoder().encode(password).length > 72) {
      setError("Use a password of at most 72 UTF-8 bytes.");
      return;
    }

    requestInFlight.current = true;
    setError("");
    setSubmitting(true);
    try {
      setAccount(await registerAccount({
        username: String(data.get("username")),
        email: String(data.get("email")),
        password,
      }));
    } catch (failure) {
      setError(failure instanceof RegistrationError ? failure.message : "Could not reach registration. Try again.");
    } finally {
      requestInFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <AuthCard title={account ? "Account created" : "Create an account"}
      description={account ? undefined : "Publish clips, follow creators, and save your favorites."}
      footer={!account && <p>Already have an account? <Link to="/account">Sign in</Link></p>}>
          {account ? (
            <>
              <p className="auth-success" role="status"><CircleCheck size={20} aria-hidden /> Your username is @{account.username}.</p>
              <Link className="auth-primary" to="/account">Sign in</Link>
              <Link className="inline-link" to="/">Return to Home</Link>
            </>
          ) : (
            <form className="identity-form auth-form" onSubmit={submit} aria-busy={submitting}>
              <label>Username
                <input name="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}"
                  autoComplete="username" aria-describedby="username-description" />
              </label>
              <small id="username-description">Use 3 to 24 letters, digits or underscores.</small>
              <label>Email
                <input type="email" name="email" required maxLength={254} autoComplete="email" />
              </label>
              <PasswordField required minLength={8} maxLength={72}
                autoComplete="new-password" aria-describedby="password-description" />
              <small id="password-description">Use at least 8 characters.</small>
              {error && <p role="alert" className="form-error auth-error">{error}</p>}
              <button className="auth-primary" type="submit" disabled={submitting}>
                {submitting ? "Creating account…" : "Create account"}
              </button>
            </form>
          )}
    </AuthCard>
  );
}
