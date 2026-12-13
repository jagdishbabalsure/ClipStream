import { Heart } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { authorized, SessionError } from "../identity/session";

type Like = { liked: boolean; count: number };

export function ClipLike({ videoId, variant = "inline", onChange }: {
  videoId: string; variant?: "inline" | "rail"; onChange?: (liked: boolean) => void;
}) {
  const [state, setState] = useState<Like>();
  const [pending, setPending] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [error, setError] = useState(false);
  const path = "/api/engagement/videos/" + videoId + "/like";

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        let result: Like;
        try {
          result = await authorized<Like>(path);
        } catch (failure) {
          if (!(failure instanceof SessionError) || failure.status !== 401) throw failure;
          const response = await fetch(path, { cache: "no-store" });
          if (!response.ok) throw new Error("Like count unavailable");
          result = await response.json();
        }
        if (active) setState(result);
      } catch {
        if (active) setError(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [path]);

  async function toggle() {
    if (!state || pending) return;
    setPending(true);
    setError(false);
    try {
      const result = await authorized<Like>(path, { method: state.liked ? "DELETE" : "PUT" });
      setState(result);
      onChange?.(result.liked);
    } catch (failure) {
      if (failure instanceof SessionError && failure.status === 401) setSignIn(true);
      else setError(true);
    } finally {
      setPending(false);
    }
  }

  return <div className={variant === "rail" ? "clip-engagement clip-engagement-rail" : "clip-engagement"}>
    {state && <button type="button" className={variant === "rail" ? "clip-like rail-btn" : "clip-like"}
      aria-label={state.liked ? "Unlike clip" : "Like clip"}
      aria-pressed={state.liked} disabled={pending} onClick={() => void toggle()}>
      <span className={variant === "rail" ? "rail-circle" : undefined}>
        <Heart size={variant === "rail" ? 22 : 18} fill={state.liked ? "currentColor" : "none"} aria-hidden />
      </span>
      <span className={variant === "rail" ? "rail-label" : undefined}>{state.count}</span>
    </button>}
    {signIn && <Link className={variant === "rail" ? "inline-link rail-notice-link" : "inline-link"} to="/account">Sign in to like</Link>}
    {error && <p role="status" className={variant === "rail" ? "rail-notice" : undefined}>Likes are temporarily unavailable.</p>}
  </div>;
}
