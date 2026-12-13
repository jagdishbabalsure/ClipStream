import { type FormEvent, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthCard, PasswordField } from "./AuthCard";
import { ProfilePreferences } from "./ProfilePreferences";
import { getProfile, login, logout, type Profile, SessionError } from "./session";

function message(error: unknown) {
  return error instanceof SessionError ? error.message : "Could not reach the account service. Try again.";
}

export function AccountScreen() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getProfile().then((account) => {
      if (active) setProfile(account);
    }).catch((failure: unknown) => {
      if (active) setError(message(failure));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      await login(String(form.get("identifier")), String(form.get("password")));
      const profile = await getProfile();
      setProfile(profile);
      const target: unknown = state?.returnTo;
      if (profile && typeof target === "string" && target.startsWith("/") && !target.startsWith("//") && !target.includes("\\")) navigate(target, { replace: true });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await logout();
      setProfile(null);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  if (!profile) return (
    <AuthCard title="Sign in" description="Continue to your saved clips, follows, and uploads."
      footer={!loading && <p>New to ClipStream? <Link to="/register">Create an account</Link></p>}>
      {loading ? <p className="ui-loading" role="status">Checking your session…</p> : <>
        <form className="identity-form auth-form" onSubmit={signIn} aria-busy={pending}>
          <label>Username or email<input name="identifier" required maxLength={254} autoComplete="username" autoCapitalize="none" /></label>
          <PasswordField required maxLength={72} autoComplete="current-password" />
          {error && <p role="alert" className="form-error auth-error">{error}</p>}
          <button className="auth-primary" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
        </form>
        {error && <button className="auth-retry" type="button" disabled={pending} onClick={() => {
          setLoading(true);
          setError("");
          setAttempt((previous) => previous + 1);
        }}>Check session again</button>}
      </>}
    </AuthCard>
  );

  return (
    <div className="account-page account-signed-in">
      <h1>Your account</h1>
      <div className="account-grid">
        <section className="status-panel account-card">
          {error && <p role="alert" className="form-error">{error}</p>}
              <div className="account-identity">
                <span className="account-badge" aria-hidden>{profile.displayName.slice(0, 1).toUpperCase()}</span>
                <div>
                  <h2>{profile.displayName}</h2>
                  <p>@{profile.username}</p>
                </div>
              </div>
              {profile.bio && <p className="account-bio">{profile.bio}</p>}
              <button type="button" disabled={pending} onClick={signOut}>{pending ? "Signing out…" : "Sign out"}</button>
        </section>
        <ProfilePreferences profile={profile} onSaved={setProfile} />
      </div>
    </div>
  );
}
