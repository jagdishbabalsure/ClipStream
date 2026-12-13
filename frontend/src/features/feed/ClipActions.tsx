import { Bookmark, ExternalLink, Link2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { authorized, SessionError } from "../identity/session";

export function ClipActions({ id, variant = "inline", showOpen = true, onSaveChange }: {
  id: string;
  variant?: "inline" | "rail";
  showOpen?: boolean;
  onSaveChange?: (saved: boolean) => void;
}) {
  const path = "/api/engagement/videos/" + id + "/save";
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [signIn, setSignIn] = useState(false);
  const detail = "/clips/" + id;
  const rail = variant === "rail";

  useEffect(() => {
    let active = true;
    authorized<{ saved: boolean }>(path).then(result => {
      if (active) setSaved(result.saved);
    }).catch(failure => {
      if (active && (!(failure instanceof SessionError) || failure.status !== 401)) {
        setMessage("Could not load saved status.");
      }
    });
    return () => { active = false; };
  }, [path]);

  async function toggle() {
    setPending(true);
    setMessage("");
    try {
      const result = await authorized<{ saved: boolean }>(path, { method: saved ? "DELETE" : "PUT" });
      setSaved(result.saved);
      onSaveChange?.(result.saved);
    } catch (failure) {
      if (failure instanceof SessionError && failure.status === 401) setSignIn(true);
      else setMessage("Could not update your saved clips.");
    } finally {
      setPending(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(detail, location.origin).href);
      setMessage("Link copied.");
    } catch {
      setMessage("Open the clip to copy its address.");
    }
  }

  return <div className={rail ? "clip-engagement clip-engagement-rail" : "clip-engagement"}>
    <button type="button" className={rail ? "rail-btn" : undefined}
      aria-label={saved ? "Unsave clip" : "Save clip"}
      onClick={() => void toggle()} disabled={pending} aria-pressed={saved}>
      <span className={rail ? "rail-circle" : undefined}>
        <Bookmark size={rail ? 21 : 16} fill={saved ? "currentColor" : "none"} aria-hidden />
      </span>
      <span className={rail ? "rail-label" : undefined}>{rail ? (saved ? "Saved" : "Save") : (saved ? "Unsave clip" : "Save clip")}</span>
    </button>
    <button type="button" className={rail ? "rail-btn" : undefined} aria-label="Copy link" onClick={() => void copy()}>
      <span className={rail ? "rail-circle" : undefined}>
        <Link2 size={rail ? 21 : 16} aria-hidden />
      </span>
      <span className={rail ? "rail-label" : undefined}>{rail ? "Share" : "Copy link"}</span>
    </button>
    {showOpen && <Link className={rail ? "rail-btn rail-link" : "inline-link"} to={detail} aria-label="Open clip">
      {rail ? <>
        <span className="rail-circle"><ExternalLink size={22} aria-hidden /></span>
        <span className="rail-label">Details</span>
      </> : "Open clip"}
    </Link>}
    {signIn && <Link className={rail ? "inline-link rail-notice-link" : "inline-link"} to="/account">Sign in to save</Link>}
    {message && <p role="status" className={rail ? "rail-notice" : undefined}>{message}</p>}
  </div>;
}
