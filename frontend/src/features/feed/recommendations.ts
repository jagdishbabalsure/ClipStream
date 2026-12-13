import { authorized } from "../identity/session";

type Candidate = { id: string; creatorId: string; category: string; publishedAt?: string };
type Signal = Candidate & { watch?: number; liked?: boolean; saved?: boolean; updatedAt: number };
type Feedback = Pick<Signal, "watch" | "liked" | "saved">;
const memory = new Map<string, Signal[]>();
const historyLimit = 150;
const day = 86_400_000;
const storageKey = (scope: string) => "clipstream.recommendations." + scope;

type Watch = { videoId: string; progressPercent: number; watchedAt: number };
const pendingWatches = new Map<string, Watch[]>();
const syncingWatches = new Map<string, Promise<void>>();

function watchQueue(scope: string) {
  const cached = pendingWatches.get(scope);
  if (cached) return cached;
  let entries: Watch[] = [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(scope) + ".pending") ?? "null");
    entries = Array.isArray(saved) ? saved : history(scope).filter(row => row.watch).map(row => ({
      videoId: row.id, progressPercent: Math.round((row.watch ?? 0) * 100), watchedAt: row.updatedAt,
    }));
  } catch { /* Browser storage is optional. */ }
  pendingWatches.set(scope, entries);
  return entries;
}

function saveQueue(scope: string, entries: Watch[]) {
  pendingWatches.set(scope, entries);
  try { localStorage.setItem(storageKey(scope) + ".pending", JSON.stringify(entries)); }
  catch { /* Keep unsent watches in memory. */ }
}

function syncWatches(scope: string) {
  const current = syncingWatches.get(scope);
  if (current) return current;
  if (!watchQueue(scope).length) return Promise.resolve();
  const sync = (async () => {
    while (watchQueue(scope).length) {
      const batch = watchQueue(scope);
      if (batch.every(watch => Date.now() - watch.watchedAt >= 30 * day)) {
        saveQueue(scope, []);
        break;
      }
      await authorized<void>(historyPath(scope) + "/watches", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batch),
      });
      const sent = new Set(batch);
      saveQueue(scope, watchQueue(scope).filter(watch => !sent.has(watch)));
    }
  })().finally(() => syncingWatches.delete(scope));
  syncingWatches.set(scope, sync);
  return sync;
}

function historyPath(scope: string) {
  return "/api/engagement/recommendations/" + encodeURIComponent(scope);
}

export function saveMemberWatch(scope: string, videoId: string, fraction: number) {
  const entries = watchQueue(scope);
  const existing = entries.find(row => row.videoId === videoId);
  const watch = {
    videoId,
    progressPercent: Math.max(existing?.progressPercent ?? 0, Math.round(fraction * 100)),
    watchedAt: Date.now(),
  };
  saveQueue(scope, [watch, ...entries.filter(row => row.videoId !== videoId)].slice(0, historyLimit));
  void syncWatches(scope).catch(() => { /* Retry on the next milestone or feed visit. */ });
}

export async function loadMemberHistory(scope: string) {
  await syncWatches(scope).catch(() => {});
  const entries = await authorized<Signal[]>(historyPath(scope));
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const cached = new Map(history(scope).map(entry => [entry.id, entry]));
  for (const watch of watchQueue(scope)) {
    const entry = byId.get(watch.videoId) ?? cached.get(watch.videoId);
    if (!entry) continue;
    byId.set(entry.id, { ...entry, watch: Math.max(entry.watch ?? 0, watch.progressPercent / 100),
      updatedAt: Math.max(entry.updatedAt, watch.watchedAt) });
  }
  storeHistory(scope, [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, historyLimit));
}

function history(scope: string) {
  const cached = memory.get(scope);
  if (cached) return cached;
  let entries: Signal[] = [];
  try {
    const storage = scope === "guest" ? sessionStorage : localStorage;
    const data: unknown = JSON.parse(storage.getItem(storageKey(scope)) ?? "[]");
    if (Array.isArray(data)) entries = data.filter(entry => entry && typeof entry.id === "string" &&
      typeof entry.category === "string" && typeof entry.creatorId === "string" &&
      Number.isFinite(entry.updatedAt)).slice(0, historyLimit);
  } catch { /* Recommendations also work without browser storage. */ }
  memory.set(scope, entries);
  return entries;
}

export function recordInterest(scope: string, clip: Candidate, feedback: Feedback) {
  const entries = history(scope);
  const previous = entries.find(entry => entry.id === clip.id);
  if (feedback.watch !== undefined && (previous?.watch ?? 0) >= feedback.watch) return;
  const next = [{ ...previous, ...clip, ...feedback, updatedAt: Date.now() },
    ...entries.filter(entry => entry.id !== clip.id)].slice(0, historyLimit);
  storeHistory(scope, next);
}

function storeHistory(scope: string, entries: Signal[]) {
  memory.set(scope, entries);
  try {
    const storage = scope === "guest" ? sessionStorage : localStorage;
    storage.setItem(storageKey(scope), JSON.stringify(entries));
  } catch { /* The current tab still has the recent signals. */ }
}

function variation(id: string, seed: number) {
  let hash = seed;
  for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296;
}

export function recommend<T extends Candidate>(clips: T[], scope: string, interests: string[],
  seed: number, previous: T[], now = Date.now()): T[] {
  const categories = new Map<string, number>();
  const creators = new Map<string, number>();
  const seen = new Set<string>();
  for (const entry of history(scope)) {
    const age = Math.max(0, (now - entry.updatedAt) / day);
    if (age > 30) continue;
    if (entry.watch) seen.add(entry.id);
    const weight = ((entry.watch ?? 0) * 1.5 + (entry.liked ? 2 : 0) + (entry.saved ? 3 : 0))
      * Math.pow(0.5, age / 7);
    categories.set(entry.category, (categories.get(entry.category) ?? 0) + weight);
    creators.set(entry.creatorId, (creators.get(entry.creatorId) ?? 0) + weight);
  }

  const excluded = new Set(previous.map(clip => clip.id));
  const candidates = clips.filter(clip => !excluded.has(clip.id)).map(clip => {
    excluded.add(clip.id);
    const age = (now - Date.parse(clip.publishedAt ?? "")) / day;
    const freshness = Number.isFinite(age) ? 0.7 / (1 + Math.max(0, age) / 7) : 0;
    const relevance = (interests.includes(clip.category) ? 1.8 : 0)
      + Math.min(2.2, (categories.get(clip.category) ?? 0) * 0.45)
      + Math.min(1.2, (creators.get(clip.creatorId) ?? 0) * 0.25);
    return { clip, relevance, base: freshness + variation(clip.id, seed) * 1.7 - (seen.has(clip.id) ? 4 : 0) };
  });
  const ranked: T[] = [];
  while (candidates.length) {
    const last = ranked.at(-1) ?? previous.at(-1);
    const recentCreators = [...previous.slice(-3), ...ranked.slice(-3)].slice(-3);
    const exploring = (previous.length + ranked.length) % 4 === 3;
    const score = ({ clip, relevance, base }: typeof candidates[number]) => base
      + (exploring ? -relevance * 0.25 : relevance)
      - (last?.category === clip.category ? 1.1 : 0)
      - (recentCreators.some(recent => recent.creatorId === clip.creatorId) ? 2.2 : 0);
    let best = 0;
    for (let index = 1; index < candidates.length; index++) {
      if (score(candidates[index]) > score(candidates[best])) best = index;
    }
    ranked.push(candidates.splice(best, 1)[0].clip);
  }
  return ranked;
}
