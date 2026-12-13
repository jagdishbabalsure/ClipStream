import { Flag } from "lucide-react";
import { type FormEvent, useState } from "react";
import { SignInPrompt } from "../identity/SignInPrompt";
import { authorized, SessionError } from "../identity/session";

export function ReportClip({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await authorized<void>("/api/videos/" + id + "/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      setOpen(false);
      setMessage("Report received.");
    } catch (error) {
      if (error instanceof SessionError && error.status === 401) setSignIn(true);
      else setMessage("Could not submit your report.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="report-clip-wrap">
    <button type="button" className="report-clip-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Flag size={15} aria-hidden /> Report clip
    </button>
    {open && <form className="identity-form report-clip-form" onSubmit={event => void submit(event)}>
      <label>Why are you reporting this clip?<textarea name="reason" required maxLength={400} rows={3} /></label>
      <button disabled={busy}>Submit report</button>
    </form>}
    {signIn && <SignInPrompt message="Sign in to report a clip." />}
    {message && <p role="status">{message}</p>}
  </div>;
}
