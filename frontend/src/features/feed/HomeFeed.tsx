import { ArrowLeft, ChevronDown, ChevronUp, Music2, Play } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ClipPlayer } from "../upload/ClipPlayer";
import { getProfile, type Profile } from "../identity/session";
import { loadMemberHistory, recommend, recordInterest } from "./recommendations";

import { ClipComments } from "./ClipComments";
import { ClipActions } from "./ClipActions";
import { ClipLike } from "./ClipLike";
import { ShortCreator } from "./ShortCreator";

type Clip = { id: string; creatorId: string; caption: string; category: string; durationMs?: number; publishedAt?: string; thumbnailUrl: string };
type Page = { items: Clip[]; nextCursor: string | null };

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
}

function formatDuration(ms?: number) {
  if (!ms || ms <= 0) return "";
  const total = Math.round(ms / 1000);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

export function HomeFeed({ creatorId }: { creatorId?: string } = {}) {
  const [searchParams] = useSearchParams();
  const urlQuery = creatorId ? "" : (searchParams.get("q") ?? "").trim();
  const [clips, setClips] = useState<Clip[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [request, setRequest] = useState<{ cursor: string | null; query: string }>({ cursor: null, query: urlQuery });
  const [searchPlayerOpen, setSearchPlayerOpen] = useState(false);
  const openingIndex = useRef<number | null>(null);
  const focusResult = useRef<number | null>(null);
  const resultButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const searchGrid = Boolean(urlQuery) && !searchPlayerOpen;
  const [activeIndex, setActiveIndex] = useState(0);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLElement | null>>([]);
  const hasPlayedOnce = useRef(false);
  const [recommendationSeed] = useState(() => Math.floor(Math.random() * 4294967296));
  const audience = useRef<Profile | null>(null);
  const rankedFeed = !creatorId && !urlQuery;
  const audienceId = audience.current?.id;
  const activePosition = useRef(0);
  const rankingActive = useRef(rankedFeed);

  useLayoutEffect(() => {
    activePosition.current = activeIndex;
    rankingActive.current = rankedFeed;
  }, [activeIndex, rankedFeed]);

  useEffect(() => {
    if (creatorId) return;
    setRequest((prev) => prev.query === urlQuery ? prev : { cursor: null, query: urlQuery });
    setLoading(true);
    setError(false);
    setPlaying(undefined);
    hasPlayedOnce.current = false;
    setClips([]);
    setCursor(null);
    setActiveIndex(0);
    setSearchPlayerOpen(false);
    openingIndex.current = null;
    focusResult.current = null;
  }, [creatorId, urlQuery]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const params = new URLSearchParams();
        if (creatorId) params.set("creator", creatorId);
        if (request.cursor) params.set("cursor", request.cursor);
        if (request.query) params.set("q", request.query);
        const ranked = !creatorId && !request.query;
        if (ranked) params.set("limit", "30");
        const path = (request.query ? "/api/search" : "/api/feed/latest") + "?" + params;
        const [response, profile] = await Promise.all([
          fetch(path, { signal: controller.signal, cache: "no-store" }),
          ranked && !request.cursor ? getProfile().catch(() => null) : Promise.resolve(audience.current),
        ]);
        if (!response.ok) throw new Error("Feed request failed");
        const page: Page = await response.json();
        if (ranked && !request.cursor && profile && !controller.signal.aborted) {
          await loadMemberHistory(profile.id).catch(() => { /* Rank from the local cache during an outage. */ });
        }
        if (controller.signal.aborted) return;
        audience.current = profile;
        setClips((previous) => {
          const loaded = request.cursor ? previous : [];
          const items = ranked ? recommend(page.items, profile?.id ?? "guest",
            profile?.categoryIds ?? [], recommendationSeed, loaded) : page.items;
          return [...loaded, ...items];
        });
        setCursor(page.nextCursor);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [creatorId, request, recommendationSeed]);

  useEffect(() => {
    if (creatorId || searchGrid || clips.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const index = Number((entry.target as HTMLElement).dataset.shortIndex ?? "0");
            if (!Number.isNaN(index)) {
              setActiveIndex(index);
              if (hasPlayedOnce.current && clips[index]) {
                setPlaying(clips[index].id);
              }
            }
          }
        }
      },
      { root: feedRef.current, threshold: 0.65 },
    );
    for (const element of cardRefs.current) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [creatorId, clips, searchGrid]);

  useEffect(() => {
    if (creatorId || searchGrid || loading || error || !cursor || clips.length === 0) return;
    if (activeIndex >= clips.length - 2) {
      setLoading(true);
      setRequest((prev) => ({ cursor, query: prev.query }));
    }
  }, [creatorId, activeIndex, clips.length, cursor, loading, error, searchGrid]);

  useEffect(() => {
    if (creatorId || searchGrid || clips.length <= 1) return;
    function onKeyDown(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const next = Math.min(clips.length - 1, activeIndex + 1);
        cardRefs.current[next]?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prev = Math.max(0, activeIndex - 1);
        cardRefs.current[prev]?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [creatorId, clips.length, activeIndex, searchGrid]);

  useLayoutEffect(() => {
    if (searchGrid && focusResult.current !== null) {
      resultButtons.current[focusResult.current]?.focus();
      focusResult.current = null;
      return;
    }
    const index = openingIndex.current;
    const feed = feedRef.current;
    const clip = index === null ? null : cardRefs.current[index];
    if (!searchPlayerOpen || !feed || !clip) return;
    feed.scrollTop += clip.getBoundingClientRect().top - feed.getBoundingClientRect().top;
    openingIndex.current = null;
  }, [searchGrid, searchPlayerOpen]);

  function fetchPage(next: string | null, query = request.query) {
    setLoading(true);
    setError(false);
    if (!next) { setPlaying(undefined); hasPlayedOnce.current = false; setClips([]); setCursor(null); setActiveIndex(0); }
    setRequest({ cursor: next, query });
  }

  function jumpTo(index: number) {
    const bounded = Math.max(0, Math.min(clips.length - 1, index));
    cardRefs.current[bounded]?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    setActiveIndex(bounded);
  }

  function startPlaying(id: string) {
    hasPlayedOnce.current = true;
    setPlaying(id);
  }

  function learn(clip: Clip, scope: string, feedback: Parameters<typeof recordInterest>[2]) {
    recordInterest(scope, clip, feedback);
    if (!rankingActive.current || scope !== (audience.current?.id ?? "guest")) return;
    const interests = audience.current?.categoryIds ?? [];
    // Keep the active and next card in place, including while a scroll is settling.
    const keep = activePosition.current + 2;
    setClips(previous => {
      if (previous.length <= keep + 1) return previous;
      const prefix = previous.slice(0, keep);
      return [...prefix, ...recommend(previous.slice(keep), scope, interests, recommendationSeed, prefix)];
    });
  }

  if (searchGrid) {
    return <section className="clip-search-results" aria-label="Clip search results">
      <h1>Search results</h1>
      <p className="clip-search-summary">
        {clips.length} {clips.length === 1 ? "clip" : "clips"}{cursor ? " loaded" : ""} for “{urlQuery}”
      </p>
      {loading && clips.length === 0 && <div className="clip-search-grid" aria-hidden="true">
        {[0, 1, 2, 3].map(index => <div key={index} className="ui-search-placeholder" />)}
      </div>}
      {clips.length > 0 && <div className="clip-search-grid">
        {clips.map((clip, index) => <button className="clip-search-tile" type="button" key={clip.id}
          ref={element => { resultButtons.current[index] = element; }}
          aria-label={"Watch " + (clip.caption || "clip") + " (" + (index + 1) + ")"}
          onClick={() => {
            openingIndex.current = index;
            setActiveIndex(index);
            startPlaying(clip.id);
            setSearchPlayerOpen(true);
          }}>
          <img src={clip.thumbnailUrl} alt="" loading="lazy" />
          <span className="clip-search-tile-info">
            <strong>{clip.caption || "Untitled clip"}</strong>
            {clip.durationMs ? <small>{formatDuration(clip.durationMs)}</small> : null}
          </span>
        </button>)}
      </div>}
      {loading && <p className="ui-loading" role="status">Loading clips…</p>}
      {error && <div className="status-panel">
        <p role="alert">Could not load search results.</p>
        <button onClick={() => fetchPage(request.cursor)}>Try again</button>
      </div>}
      {!loading && !error && clips.length === 0 && <p>No clips match your search.</p>}
      {cursor && !loading && !error && <button className="feed-more" onClick={() => fetchPage(cursor)}>Load more clips</button>}
    </section>;
  }

  if (creatorId) {
    return <>
      <h2 className="creator-clips-title">Published clips</h2>
      {clips.length > 0 && <div className="latest-clips creator-shorts-grid">
        {clips.map((clip) => <article className="status-panel feed-card creator-short-card" key={clip.id}>
          {playing === clip.id ? <ClipPlayer key={clip.id} videoId={clip.id} /> :
            <button type="button" className="clip-cover" aria-label={"Play " + (clip.caption || "clip")}
              onClick={() => startPlaying(clip.id)}>
              <img src={clip.thumbnailUrl} alt="" loading="lazy" />
              <span><Play size={14} fill="currentColor" aria-hidden /> Play clip</span>
            </button>}
          <span className="clip-category">{clip.category.replaceAll("-", " ")}</span>
          {clip.caption && <h2>{clip.caption}</h2>}
          <div className="creator-card-actions">
            <ClipLike videoId={clip.id} />
            <ClipActions id={clip.id} />
            <ClipComments videoId={clip.id} />
          </div>
        </article>)}
      </div>}
      {loading && <p className="ui-loading" role="status">Loading clips…</p>}
      {error && <div className="status-panel">
        <p role="alert">Could not load clips.</p>
        <button onClick={() => fetchPage(request.cursor)}>Try again</button>
      </div>}
      {!loading && !error && clips.length === 0 && <div className="status-panel">
        <p>No clips have been published yet.</p>
      </div>}
      {cursor && !loading && !error && <button className="feed-more" onClick={() => fetchPage(cursor)}>Load more clips</button>}
    </>;
  }

  return <div className={searchPlayerOpen ? "shorts-workspace search-shorts-workspace" : "shorts-workspace"}>
    <h1 className="sr-only">{rankedFeed ? "For you" : "Search results"}</h1>
    {searchPlayerOpen && <button className="search-results-back" type="button" onClick={() => {
      focusResult.current = activeIndex;
      setPlaying(undefined);
      hasPlayedOnce.current = false;
      setSearchPlayerOpen(false);
    }}><ArrowLeft size={16} aria-hidden /> Back to results</button>}

    {clips.length > 0 && <div className="shorts-feed" ref={feedRef}>
      {clips.map((clip, index) => <article
        className={
          (index === activeIndex ? "short-card is-active" : "short-card") +
          (playing === clip.id ? " is-playing" : "")
        }
        key={clip.id}
        data-short-index={index}
        ref={(el) => { cardRefs.current[index] = el; }}
      >
        <div className="short-meta-col">
          <ShortCreator creatorId={clip.creatorId} />
          {clip.caption && <h2 className="short-title">{clip.caption}</h2>}
          <div className="short-meta-pills">
            <span className="short-audio-pill">
              <Music2 size={13} aria-hidden /> {clip.category.replaceAll("-", " ")}
            </span>
            {clip.durationMs ? <span className="short-duration-pill">{formatDuration(clip.durationMs)}</span> : null}
          </div>
        </div>

        <div className="short-stage">
          {playing === clip.id ? <ClipPlayer key={clip.id} videoId={clip.id} variant="short"
            onWatch={rankedFeed ? (watch, viewerId) => learn(clip, viewerId ?? "guest", { watch }) : undefined} /> : <>
            <button type="button" className="clip-cover short-cover" aria-label={"Play " + (clip.caption || "clip")}
              onClick={() => startPlaying(clip.id)}>
              <img src={clip.thumbnailUrl} alt="" loading="lazy" />
              <span className="short-play-orb">
                <Play size={26} fill="currentColor" aria-hidden />
                <span className="sr-only">Play clip</span>
              </span>
            </button>
          </>}
        </div>

        <aside className="short-rail" aria-label="Clip actions">
          <ClipLike videoId={clip.id} variant="rail" onChange={rankedFeed && audienceId
            ? liked => learn(clip, audienceId, { liked }) : undefined} />
          <ClipComments videoId={clip.id} variant="drawer" />
          <ClipActions id={clip.id} variant="rail" onSaveChange={rankedFeed && audienceId
            ? saved => learn(clip, audienceId, { saved }) : undefined} />
        </aside>
      </article>)}

      {cursor && !loading && !error && <div className="feed-more-wrap">
        <button className="feed-more" onClick={() => fetchPage(cursor)}>Load more clips</button>
      </div>}
    </div>}

    {clips.length > 1 && <div className="shorts-stepper" aria-label="Feed navigation">
      <button type="button" className="stepper-btn" aria-label="Previous clip"
        disabled={activeIndex <= 0} onClick={() => jumpTo(activeIndex - 1)}>
        <ChevronUp size={22} aria-hidden />
      </button>
      <button type="button" className="stepper-btn" aria-label="Next clip"
        disabled={activeIndex >= clips.length - 1} onClick={() => jumpTo(activeIndex + 1)}>
        <ChevronDown size={22} aria-hidden />
      </button>
    </div>}

    {loading && <p className="feed-status ui-loading" role="status">Loading clips…</p>}
    {error && <div className="status-panel feed-fallback">
      <p role="alert">Could not load clips.</p>
      <button onClick={() => fetchPage(request.cursor)}>Try again</button>
    </div>}
    {!loading && !error && clips.length === 0 && <div className="empty-feed">
      <div className="empty-feed-copy">
        <p>{request.query ? "No clips match your search." : "No clips have been published yet."}</p>
        <Link className="inline-link" to="/upload">Upload a clip</Link>
      </div>
    </div>}
  </div>;
}
