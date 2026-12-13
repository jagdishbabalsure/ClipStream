import { type ComponentProps, type ReactNode, useState } from "react";
import { Eye, EyeOff, Play } from "lucide-react";
import { Link } from "react-router-dom";

export function AuthCard({ title, description, children, footer }: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return <div className="auth-page">
    <section className="status-panel auth-card" aria-labelledby="auth-title">
      <header className="auth-heading">
        <Link className="auth-home" to="/"><Play size={16} fill="currentColor" aria-hidden /> ClipStream</Link>
        <h1 id="auth-title">{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {children}
      {footer && <footer className="auth-footer">{footer}</footer>}
    </section>
  </div>;
}

export function PasswordField(props: Omit<ComponentProps<"input">, "name" | "type">) {
  const [visible, setVisible] = useState(false);
  return <div className="auth-password">
    <label htmlFor="auth-password">Password</label>
    <div className="auth-password-control">
      <input {...props} id="auth-password" name="password" type={visible ? "text" : "password"} />
      <button type="button" aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible(previous => !previous)}>
        {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  </div>;
}
