import { Link, useLocation } from "react-router-dom";

export function SignInPrompt({ message }: { message: string }) {
  const location = useLocation();
  return <section className="status-panel" aria-label="Sign-in required">
    <p>{message}</p>
    <Link className="inline-link" to="/account" state={{ returnTo: location.pathname + location.search }}>Sign in</Link>
    <Link className="inline-link" to="/register">Create an account</Link>
  </section>;
}
