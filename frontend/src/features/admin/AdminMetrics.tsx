import { Activity, Film, Flag, HardDrive, Layers, Users as UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { authorized } from "../identity/session";

type Users = { total: number; active: number; suspended: number; administrators: number };
type Videos = { posts: number; published: number; removed: number; processing: number; failed: number;
  sourceBytes: number; segmentBytes: number; renditions: number; pendingReports: number };
type Rendition = { qualityLabel: string; width: number; height: number; averageBandwidth: number;
  peakBandwidth: number; segmentCount: number; sizeBytes: number };
type Storage = { caption: string; creatorId: string; originalSizeBytes: number; originalFormat: string;
  durationMs: number; createdAt: string; publishedAt?: string; hasPlayback: boolean; renditions: Rendition[] };

function bytes(value: number) {
  if (value < 1024) return value.toLocaleString() + " B";
  const magnitude = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 4);
  return (value / 1024 ** magnitude).toLocaleString(undefined, { maximumFractionDigits: 1 })
    + " " + ["B", "KiB", "MiB", "GiB", "TiB"][magnitude];
}

export function AdminMetrics({ revision }: { revision: number }) {
  const [users, setUsers] = useState<Users>();
  const [videos, setVideos] = useState<Videos>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    Promise.allSettled([
      authorized<Users>("/api/users/admin/summary"),
      authorized<Videos>("/api/videos/admin/summary"),
    ]).then(([accounts, library]) => {
      if (!active) return;
      if (accounts.status === "fulfilled") setUsers(accounts.value);
      if (library.status === "fulfilled") setVideos(library.value);
      setFailed(accounts.status === "rejected" || library.status === "rejected");
    });
    return () => { active = false; };
  }, [revision]);

  const tiles = [
    ["Total users", users?.total, users && users.active + " active · " + users.suspended + " suspended", UsersIcon],
    ["Total posts", videos?.posts, videos && videos.published + " published · " + videos.removed + " removed", Film],
    ["Processing", videos?.processing, videos && videos.failed + " failed", Activity],
    ["Pending reports", videos?.pendingReports, videos ? (videos.pendingReports === 0 ? "Queue clear" : "Needs review") : undefined, Flag],
    ["Original storage", videos && bytes(videos.sourceBytes), "Uploaded source files", HardDrive],
    ["Recorded HLS storage", videos && bytes(videos.segmentBytes), videos && videos.renditions + " renditions", Layers],
  ] as const;

  return <>
    <dl className="admin-metrics" aria-label="Platform overview">
      {tiles.map(([label, value, detail, Icon]) => <div key={label} className="admin-metric-card">
        <dt><Icon size={15} aria-hidden /> {label}</dt>
        <dd>{value ?? "—"}</dd>
        {detail && <small>{detail}</small>}
      </div>)}
    </dl>
    {failed && <p role="alert" className="form-error">Some dashboard totals could not be loaded.</p>}
  </>;
}

export function ClipStorage({ id }: { id: string }) {
  const [storage, setStorage] = useState<Storage>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    authorized<Storage>("/api/videos/admin/videos/" + id + "/storage")
      .then(result => { if (active) setStorage(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);

  if (failed) return <p role="alert" className="form-error">Could not load storage details.</p>;
  if (!storage) return <p className="ui-loading" role="status">Loading storage details…</p>;
  return <section aria-label="Video storage details" className="admin-storage">
    <h3>Storage and formats</h3>
    <dl className="admin-storage-grid">
      <div><dt>Original</dt><dd>{storage.originalFormat} · {bytes(storage.originalSizeBytes)}</dd></div>
      <div><dt>Runtime</dt><dd>{(storage.durationMs / 1000).toLocaleString()} seconds</dd></div>
      <div><dt>Uploaded</dt><dd>{new Date(storage.createdAt).toLocaleString()}</dd></div>
      <div><dt>Playback</dt><dd>{storage.hasPlayback ? "HLS playlists with MPEG-TS segments" : "Awaiting processing"}</dd></div>
    </dl>
    {storage.renditions.length > 0 && <ul className="admin-renditions">{storage.renditions.map(item =>
      <li key={item.qualityLabel}>
        <div className="admin-rendition-head">
          <strong>{item.qualityLabel}</strong>
          <span>{item.width}×{item.height}</span>
        </div>
        <div className="admin-rendition-meta">
          <span>{item.segmentCount} segments · {bytes(item.sizeBytes)}</span>
          <small>Average {(item.averageBandwidth / 1000).toFixed(0)} kbps · peak {(item.peakBandwidth / 1000).toFixed(0)} kbps</small>
        </div>
      </li>)}</ul>}
    {storage.hasPlayback && storage.renditions.length === 0 && <p>Per-rendition metrics were not recorded for this earlier clip.</p>}
  </section>;
}
