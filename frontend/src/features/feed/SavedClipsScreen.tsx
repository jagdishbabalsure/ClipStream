import { Bookmark, Clock3, Play, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { authorized, SessionError } from "../identity/session";

type SavedClip = { id: string; thumbnailUrl: string };
type SavedPage = { items: SavedClip[]; nextCursor: string | null };
type ClipMeta = { caption: string; category: string; durationMs: number };

const metaCache = new Map<string, ClipMeta>();

function formatDuration(ms: number) {
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function SavedCard({ item }: { item: SavedClip }) {
  const [meta, setMeta] = useState<ClipMeta | undefined>(() => metaCache.get(item.id));

  useEffect(() => {
    if (metaCache.has(item.id)) return;
    const controller = new AbortController();
    fetch("/api/videos/" + encodeURIComponent(item.id), { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<ClipMeta>) : null))
      .then((data) => {
        if (data && !controller.signal.aborted) {
          metaCache.set(item.id, data);
          setMeta(data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [item.id]);

  return (
    <article className="status-panel saved-short-card">
      <Link className="saved-short-link" to={"/clips/" + item.id} aria-label="Open saved clip">
        <img src={item.thumbnailUrl} alt="" loading="lazy" />
        <div className="saved-card-top">
          {meta?.category && <span className="saved-cat-pill">{meta.category.replaceAll("-", " ")}</span>}
          {meta?.durationMs ? (
            <span className="saved-dur-pill">
              <Clock3 size={12} aria-hidden /> {formatDuration(meta.durationMs)}
            </span>
          ) : null}
        </div>
        <span className="saved-play-center" aria-hidden>
          <Play size={22} fill="currentColor" />
        </span>
        <div className="saved-card-bottom">
          {meta?.caption && <p className="saved-card-caption">{meta.caption}</p>}
          <span className="saved-short-badge">
            <Play size={13} fill="currentColor" aria-hidden /> Open clip
          </span>
        </div>
      </Link>
    </article>
  );
}

export function SavedClipsScreen() {
  const [items, setItems] = useState<SavedClip[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [request, setRequest] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<number>();

  useEffect(() => {
    let active = true;
    const path = "/api/engagement/saved" + (request ? "?cursor=" + encodeURIComponent(request) : "");
    authorized<SavedPage>(path).then(page => {
      if (!active) return;
      setItems(current => request ? [...current, ...page.items] : page.items);
      setNext(page.nextCursor);
    }).catch(failure => {
      if (active) setError(failure instanceof SessionError ? failure.status : 500);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request]);

  return <section className="saved-workspace">
    <header className="saved-header">
      <div className="saved-header-title">
        <span className="saved-header-icon" aria-hidden><Bookmark size={20} /></span>
        <div>
          <h1>Saved clips</h1>
          <p className="saved-subtitle">Your private collection of bookmarked Shorts</p>
        </div>
      </div>
      {!loading && !error && items.length > 0 && (
        <span className="saved-count-pill">{items.length}{next ? "+" : ""} saved</span>
      )}
    </header>

    {loading && <p role="status" className="saved-status ui-loading">Loading saved clips…</p>}

    {error === 401 && (
      <div className="status-panel saved-empty-card">
        <span className="saved-empty-orb" aria-hidden><Bookmark size={28} /></span>
        <h2>Sign in to view your saved clips</h2>
        <p>Keep your favorite Shorts organized in one private place.</p>
        <Link className="inline-link saved-cta-link" to="/account">Sign in to see saved clips</Link>
      </div>
    )}

    {error && error !== 401 && <p role="alert" className="form-error">Could not load your saved clips.</p>}

    {!loading && !error && items.length === 0 && (
      <div className="status-panel saved-empty-card">
        <span className="saved-empty-orb" aria-hidden><Sparkles size={28} /></span>
        <h2>Nothing saved yet</h2>
        <p>Save a clip from Home to find it here.</p>
        <Link className="inline-link saved-cta-link" to="/">Browse Shorts</Link>
      </div>
    )}

    {items.length > 0 && (
      <div className="latest-clips saved-shorts-grid">
        {items.map(item => <SavedCard key={item.id} item={item} />)}
      </div>
    )}

    {next && !loading && !error && (
      <div className="feed-more-wrap">
        <button className="feed-more" onClick={() => {
          setLoading(true);
          setRequest(next);
        }}>Load more saved clips</button>
      </div>
    )}
  </section>;
}
