import { ChevronDown, ChevronUp, MessageCircle, Send, UserRound, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { authorized, SessionError } from "../identity/session";

type Comment = { id: string; body: string; createdAt: string; canDelete: boolean };
type Page = { items: Comment[]; nextCursor: string | null };
const commentDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ClipComments({ videoId, variant = "inline", defaultOpen = false }: {
  videoId: string;
  variant?: "inline" | "drawer";
  defaultOpen?: boolean;
}) {
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const path = "/api/engagement/videos/" + videoId + "/comments";
  const [open, setOpen] = useState(defaultOpen);
  const [pending, setPending] = useState(false);
  const [items, setItems] = useState<Comment[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  const drawer = variant === "drawer";

  useEffect(() => {
    if (!drawer || !open) return;
    close.current?.focus({ preventScroll: true });

    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [drawer, open]);

  function dismissPanel() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function report(failure: unknown) {
    if (failure instanceof SessionError && failure.status === 401) {
      setSignIn(true);
    } else {
      setError(failure instanceof SessionError ? failure.message : "Comments are temporarily unavailable.");
    }
  }

  const load = useCallback(async (cursor?: string) => {
    setPending(true);
    setError("");
    const url = cursor ? path + "?cursor=" + encodeURIComponent(cursor) : path;
    try {
      let page: Page;
      try {
        page = await authorized<Page>(url);
      } catch (failure) {
        if (!(failure instanceof SessionError) || failure.status !== 401) throw failure;
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("Comments unavailable");
        page = await response.json();
      }
      setItems((previous) => cursor ? [...previous, ...page.items] : page.items);
      setNext(page.nextCursor);
    } catch (failure) {
      report(failure);
    } finally {
      setPending(false);
    }
  }, [path]);

  useEffect(() => {
    if (defaultOpen) void load();
  }, [defaultOpen, load]);

  async function post(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim() || pending) return;
    setPending(true);
    setError("");
    try {
      const comment = await authorized<Comment>(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      setItems((previous) => [comment, ...previous]);
      setBody("");
    } catch (failure) {
      report(failure);
    } finally {
      setPending(false);
    }
  }

  return <section className={drawer ? "clip-comments clip-comments-drawer-wrap" : "clip-comments clip-comments-inline-wrap"}>
    {drawer ? (
      <button type="button" ref={trigger} className="rail-btn" aria-label="Comments"
        aria-expanded={open} aria-controls={panelId} onClick={() => {
          setOpen(!open);
          if (!open && !pending) void load();
        }}>
        <span className="rail-circle"><MessageCircle size={23} aria-hidden /></span>
        <span className="rail-label">Comments</span>
      </button>
    ) : (
      <div className="comments-inline-header">
        <div className="comments-sheet-title">
          <MessageCircle size={18} aria-hidden />
          <strong>Comments</strong>
          {items.length > 0 && <span className="comments-count-pill">{items.length}{next ? "+" : ""}</span>}
        </div>
        <button type="button" className="comments-toggle-btn" aria-label="Comments"
          aria-expanded={open} aria-controls={panelId} onClick={() => {
            setOpen(!open);
            if (!open && !pending) void load();
          }}>
          <span>{open ? "Hide" : "Show"}</span>
          {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        </button>
      </div>
    )}
    {drawer && open && <div className="comment-sheet-scrim" aria-hidden="true" onClick={dismissPanel} />}
    <div id={panelId} role={drawer ? "region" : undefined} aria-label={drawer ? "Comments panel" : undefined} className={drawer ? "comments-sheet" : "comments-inline"} hidden={!open}>
      {drawer && <div className="comments-sheet-header">
        <div className="comments-sheet-title">
          <strong>Comments</strong>
          {items.length > 0 && <span className="comments-count-pill">{items.length}{next ? "+" : ""}</span>}
        </div>
        <button type="button" ref={close} className="comments-close" aria-label="Close comments" onClick={dismissPanel}>
          <X size={18} aria-hidden />
        </button>
      </div>}
      <div className={drawer ? "comments-sheet-body" : "comments-inline-body"}>
        {pending && items.length === 0 && <p className="comments-empty ui-loading" role="status">Loading comments…</p>}
        {items.length > 0 ? <ul className="comment-list">
          {items.map((comment) => <li key={comment.id} className="comment-item">
            <span className="comment-avatar" aria-hidden><UserRound size={15} /></span>
            <div className="comment-content">
              <p className="comment-body">{comment.body}</p>
              <div className="comment-meta">
                <time dateTime={comment.createdAt}>{commentDate.format(new Date(comment.createdAt))}</time>
              </div>
            </div>
          </li>)}
        </ul> : !pending && !error && (
          <div className="comments-empty-state">
            <MessageCircle size={22} aria-hidden />
            <p className="comments-empty"><strong>No comments yet.</strong></p><p>Start the conversation.</p>
          </div>
        )}
        {next && <button type="button" className="comments-more" disabled={pending} onClick={() => void load(next)}>Load more comments</button>}
      </div>
      <form className="identity-form comments-composer" onSubmit={(event) => void post(event)}>
        <label htmlFor={panelId + "-input"} className="sr-only">Write a comment</label>
        <div className="comments-composer-row">
          <textarea id={panelId + "-input"} rows={1} value={body} maxLength={500} placeholder="Add a comment…"
            onChange={(event) => setBody(event.target.value)} />
          <button type="submit" className="comments-post-btn" aria-label="Post comment" disabled={pending || !body.trim()}>
            <Send size={15} aria-hidden /> <span>Post</span>
          </button>
        </div>
      </form>
      {signIn && <Link className="inline-link" to="/account">Sign in to comment</Link>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
  </section>;
}
