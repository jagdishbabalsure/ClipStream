import { Activity, AlertTriangle, Film, Flag, LogOut, Search, ShieldAlert, Users as UsersIcon } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { GatewayStatus } from "../../components/GatewayStatus";
import { ClipPlayer } from "../upload/ClipPlayer";
import { authorized, logout, SessionError } from "../identity/session";
import { AdminLogin } from "./AdminLogin";
import { AdminMetrics, ClipStorage } from "./AdminMetrics";

type User = { id: string; username: string; displayName: string; role: string; status: string };
type UserDetail = { email: string; createdAt: string; bio: string; followers: number; following: number };
type Job = { id: string; caption: string; creatorId: string; status: string; progress: number;
  attempt: number; errorCode?: string; removed: boolean };
type Report = { id: string; videoId: string; caption: string; reason: string };
type Action = { kind: "user" | "video" | "report" | "delete"; id: string; label: string; target: string };

export function AdminScreen() {
  const [tab, setTab] = useState<"users" | "videos" | "reports">("users");
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [stateFilter, setStateFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [detailId, setDetailId] = useState<string>();
  const [jobFilter, setJobFilter] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [query, setQuery] = useState("");
  const [after, setAfter] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState<number>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<Action>();
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string>();
  const [storageId, setStorageId] = useState<string>();
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const options = new URLSearchParams({ q: query });
    if (after) options.set("after", after);
    if (tab === "videos") options.set("jobState", jobFilter);
    if (tab === "users") { options.set("state", stateFilter); options.set("role", roleFilter); }
    const request = tab === "users"
      ? authorized<User[]>("/api/users/admin/users?" + options).then(data => {
        if (active) { setUsers(data); setVerified(true); }
      })
      : tab === "reports" ? authorized<Report[]>("/api/videos/admin/reports?" + options).then(data => {
        if (active) setReports(data);
      }) : authorized<Job[]>("/api/videos/admin/jobs?" + options).then(data => {
        if (active) setJobs(data);
      });
    request.catch((failure: unknown) => {
      if (!active) return;
      if (failure instanceof SessionError && [401, 403].includes(failure.status)) setDenied(failure.status);
      else setError("Could not load the admin view.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, query, after, revision, stateFilter, roleFilter, jobFilter]);

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) { setError("Enter a reason."); return; }
    if (action.kind === "delete" && new FormData(event.currentTarget).get("confirm") !== "DELETE") {
      setError("Type DELETE to confirm."); return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const user = action.kind === "user";
      await authorized<void>(action.kind === "delete" ? "/api/users/admin/users/" + action.id + "/delete" : user ? "/api/users/admin/" + action.id + "/status"
        : action.kind === "report" ? "/api/videos/admin/reports/" + action.id
        : "/api/videos/admin/videos/" + action.id + "/visibility", {
        method: action.kind === "delete" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action.kind === "delete" ? { reason } : user || action.kind === "report" ? { status: action.target, reason } : { removed: action.target === "remove", reason }),
      });
      setNotice(action.kind === "delete" ? "User account deleted." : "Moderation action saved.");
      setAction(undefined);
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the action.");
    } finally {
      setBusy(false);
    }
  }

  async function retryJob(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await authorized("/api/videos/" + id + "/retry", { method: "POST" });
      setNotice("Processing job queued again.");
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not retry this job.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      await logout();
      setVerified(false);
      setDenied(401);
    } catch {
      setError("Could not sign out. Try again.");
    }
  }

  if (denied === 401) return <AdminLogin onAccepted={() => { setDenied(undefined); setLoading(true); setRevision(value => value + 1); }} />;
  if (denied === 403) return <section className="admin-login-card">
    <div className="admin-login-badge admin-login-badge-warn" aria-hidden><ShieldAlert size={28} /></div>
    <h1>Admin panel</h1>
    <p role="alert" className="form-error">Administrator access is required.</p>
    <button onClick={() => void signOut()}>Switch account</button>
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>;

  return <div className="admin-workspace">
    <div className="admin-title">
      <div>
        <h1>Admin panel</h1>
        <p className="admin-subtitle">Accounts, transcoding jobs, storage metrics, and moderation queue</p>
      </div>
      {verified && <button className="admin-signout-btn" onClick={() => void signOut()}>
        <LogOut size={16} aria-hidden /> <span>Sign out</span>
      </button>}
    </div>

    {verified && <AdminMetrics revision={revision} />}

    <div className="tabs admin-tabs" role="group" aria-label="Admin sections">
      <button aria-pressed={tab === "users"} onClick={() => { setTab("users"); setAfter(""); setQuery(""); setSearchDraft(""); setDetailId(undefined); setAction(undefined); }}>
        <UsersIcon size={16} aria-hidden /> Users
      </button>
      <button aria-pressed={tab === "videos"} onClick={() => { setTab("videos"); setAfter(""); setQuery(""); setSearchDraft(""); setDetailId(undefined); setAction(undefined); }}>
        <Film size={16} aria-hidden /> Clips and jobs
      </button>
      <button aria-pressed={tab === "reports"} onClick={() => { setTab("reports"); setAfter(""); setQuery(""); setSearchDraft(""); setDetailId(undefined); setAction(undefined); }}>
        <Flag size={16} aria-hidden /> Reports
      </button>
      <button type="button" className="admin-health-btn" aria-expanded={gatewayOpen} onClick={() => setGatewayOpen(!gatewayOpen)}>
        <Activity size={16} aria-hidden /> Gateway health
      </button>
    </div>

    {gatewayOpen && <section className="admin-storage admin-gateway-panel" aria-label="Gateway health"><GatewayStatus /></section>}

    <div className="admin-toolbar">
      <form key={tab} className="feed-search admin-search" onSubmit={event => {
        event.preventDefault();
        setAfter("");
        setQuery(String(new FormData(event.currentTarget).get("query") ?? "").trim());
      }}>
        <label>
          <span className="admin-field-label">Filter {tab === "users" ? "users" : tab === "reports" ? "reports" : "clips and jobs"}</span>
          <span className="admin-search-box">
            <Search size={16} aria-hidden />
            <input name="query" type="search" value={searchDraft} onChange={event => setSearchDraft(event.target.value)} maxLength={100} placeholder={tab === "users" ? "Name, @username, email, or user ID" : tab === "reports" ? "Caption, reason, report ID, or clip ID" : "Caption, category, clip, job, or creator ID"} />
          </span>
        </label>
        <button type="submit">Search</button>
        {(searchDraft || query || stateFilter || roleFilter || jobFilter) && <button type="button" onClick={() => {
          setSearchDraft(""); setQuery(""); setAfter(""); setStateFilter(""); setRoleFilter(""); setJobFilter("");
        }}>Clear filters</button>}
      </form>

      {tab === "videos" && <div className="admin-filters">
        <label>Job status<select value={jobFilter} onChange={event => { setAfter(""); setJobFilter(event.target.value); }}>
          <option value="">All states</option><option value="PUBLISHED">Published</option>
          <option value="QUEUED">Queued</option><option value="PROCESSING">Processing</option>
          <option value="FAILED">Failed</option><option value="REMOVED">Removed</option>
        </select></label>
      </div>}
      {tab === "users" && <div className="admin-filters">
        <label>Account status<select value={stateFilter} onChange={event => { setAfter(""); setStateFilter(event.target.value); }}>
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option>
        </select></label>
        <label>Role<select value={roleFilter} onChange={event => { setAfter(""); setRoleFilter(event.target.value); }}>
          <option value="">All roles</option><option value="USER">Users</option><option value="ADMIN">Administrators</option>
        </select></label>
      </div>}
    </div>

    {error && <p role="alert" className="admin-banner admin-banner-error">{error}</p>}
    {notice && <p role="status" className="admin-banner admin-banner-ok">{notice}</p>}

    {action && <form className={action.kind === "delete" || action.target === "remove" || action.target === "SUSPENDED"
      ? "status-panel identity-form admin-action-card is-danger" : "status-panel identity-form admin-action-card"}
      onSubmit={event => void apply(event)} key={action.id}>
      <div className="admin-action-head">
        <AlertTriangle size={18} aria-hidden />
        <h2>{action.label}</h2>
      </div>
      <label>Moderation reason<textarea name="reason" required maxLength={400} rows={3} placeholder="Document the reason for this moderation decision…" /></label>
      {action.kind === "delete" && <>
        <p className="admin-danger-note">Deletes the account and prevents sign-in. Existing clips can be removed under Clips and jobs.</p>
        <label>Type DELETE to confirm<input name="confirm" required autoComplete="off" placeholder="DELETE" /></label>
      </>}
      <div className="admin-action-buttons">
        <button disabled={busy} className="admin-confirm-btn">Confirm action</button>
        <button type="button" disabled={busy} className="admin-cancel-btn" onClick={() => setAction(undefined)}>Cancel</button>
      </div>
    </form>}

    {loading ? <p role="status" className="admin-loading ui-loading">Loading…</p> : tab === "users" ? <>
      <ul className="admin-rows">
        {users.map(user => <li className="status-panel admin-row-card" key={user.id}>
          <div className="admin-row-main">
            <div className="admin-user-ident">
              <span className="admin-user-avatar" aria-hidden>{user.displayName.slice(0, 1).toUpperCase()}</span>
              <div>
                <div className="admin-row-title">
                  <h2>{user.displayName}</h2>
                  <span className={user.role === "ADMIN" ? "admin-badge badge-violet" : "admin-badge badge-neutral"}>{user.role}</span>
                  <span className={user.status === "ACTIVE" ? "admin-badge badge-green" : "admin-badge badge-rose"}>{user.status}</span>
                </div>
                <p className="admin-row-sub">@{user.username} · {user.role} · {user.status}</p>
              </div>
            </div>
            <div className="admin-row-actions">
              <button type="button" aria-expanded={detailId === user.id} onClick={() => setDetailId(detailId === user.id ? undefined : user.id)}>User details</button>
              <button onClick={() => setAction({ kind: "user", id: user.id,
                label: (user.status === "ACTIVE" ? "Suspend @" : "Reactivate @") + user.username,
                target: user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}>
                {user.status === "ACTIVE" ? "Suspend user" : "Reactivate user"}
              </button>
              {user.role !== "ADMIN" && <button type="button" className="admin-danger" onClick={() => setAction({ kind: "delete", id: user.id, label: "Delete @" + user.username, target: "delete" })}>Delete user</button>}
            </div>
          </div>
          {detailId === user.id && <UserDetails key={user.id} id={user.id} />}
        </li>)}
      </ul>
      {users.length === 0 && <p className="admin-empty">No matching users.</p>}
      <div className="admin-pagination">
        {users.length === 50 && <button className="feed-more" onClick={() => setAfter(users.at(-1)!.id)}>Next users</button>}
        {after && <button className="feed-more" onClick={() => setAfter("")}>First page</button>}
      </div>
    </> : tab === "reports" ? <>
      <ul className="admin-rows">
        {reports.map(report => <li className="status-panel admin-row-card" key={report.id}>
          <div className="admin-row-main">
            <div className="admin-report-copy">
              <div className="admin-row-title">
                <h2>{report.caption || "Untitled clip"}</h2>
                <span className="admin-badge badge-amber">PENDING</span>
              </div>
              <p className="admin-report-reason">{report.reason}</p>
            </div>
            <div className="admin-row-actions">
              <button type="button" aria-expanded={previewId === report.id} onClick={() => setPreviewId(previewId === report.id ? undefined : report.id)}>Review clip</button>
              <button onClick={() => setAction({ kind: "report", id: report.id,
                label: "Mark report reviewed", target: "REVIEWED" })}>Mark reviewed</button>
              <button onClick={() => setAction({ kind: "report", id: report.id,
                label: "Dismiss report", target: "DISMISSED" })}>Dismiss report</button>
            </div>
          </div>
          {previewId === report.id && <div className="clip-stage admin-review-stage"><ClipPlayer key={report.videoId} videoId={report.videoId} /></div>}
        </li>)}
      </ul>
      {reports.length === 0 && <p className="admin-empty">No pending reports.</p>}
    </> : <>
      <ul className="admin-rows">
        {jobs.map(job => <li className="status-panel admin-row-card" key={job.id}>
          <div className="admin-row-main">
            <div className="admin-job-copy">
              <div className="admin-row-title">
                <h2>{job.caption || "Untitled clip"}</h2>
                <span className={job.removed ? "admin-badge badge-rose" : job.status === "PUBLISHED" ? "admin-badge badge-green" : job.status === "FAILED" ? "admin-badge badge-rose" : "admin-badge badge-cyan"}>
                  {job.removed ? "Removed" : job.status}
                </span>
              </div>
              <p className="admin-row-sub">{job.removed ? "Removed" : job.status} · {job.progress}% · Attempts {job.attempt}</p>
              <p className="admin-job-id">{job.id}</p>
              {job.errorCode && <p className="admin-badge badge-rose admin-err-code">{job.errorCode}</p>}
            </div>
            <div className="admin-row-actions">
              {job.status === "FAILED" && job.attempt < 3 && !job.removed && <button disabled={busy} onClick={() => void retryJob(job.id)}>Retry processing</button>}
              {job.status === "PUBLISHED" && !job.removed && <button type="button"
                aria-expanded={previewId === job.id} aria-controls={"admin-preview-" + job.id}
                onClick={() => setPreviewId(previewId === job.id ? undefined : job.id)}>
                {previewId === job.id ? "Close preview" : "Preview clip"}
              </button>}
              <button type="button" aria-expanded={storageId === job.id} onClick={() => setStorageId(storageId === job.id ? undefined : job.id)}>Storage details</button>
              {job.status === "PUBLISHED" && <button className={job.removed ? undefined : "admin-danger"} onClick={() => setAction({
                kind: "video", id: job.id, label: job.removed ? "Restore clip" : "Remove clip",
                target: job.removed ? "restore" : "remove",
              })}>{job.removed ? "Restore clip" : "Remove clip"}</button>}
            </div>
          </div>
          {previewId === job.id && job.status === "PUBLISHED" && !job.removed &&
            <section id={"admin-preview-" + job.id} className="clip-stage admin-review-stage" aria-label="Clip playback preview">
              <ClipPlayer key={job.id} videoId={job.id} />
            </section>}
          {storageId === job.id && <ClipStorage key={job.id} id={job.id} />}
        </li>)}
      </ul>
      {jobs.length === 0 && <p className="admin-empty">No matching clips or jobs.</p>}
      <div className="admin-pagination">
        {jobs.length === 50 && <button className="feed-more" onClick={() => setAfter(jobs.at(-1)!.id)}>Next clips and jobs</button>}
        {after && <button className="feed-more" onClick={() => setAfter("")}>First page</button>}
      </div>
    </>}
  </div>;
}


function UserDetails({ id }: { id: string }) {
  const [detail, setDetail] = useState<UserDetail>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    authorized<UserDetail>("/api/users/admin/users/" + id)
      .then(result => { if (active) setDetail(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);

  if (failed) return <p role="alert" className="form-error">Could not load user details.</p>;
  if (!detail) return <p className="ui-loading" role="status">Loading user details…</p>;
  return <section className="admin-storage" aria-label="User details">
    <dl className="admin-storage-grid">
      <div><dt>Account ID</dt><dd className="admin-mono">{id}</dd></div>
      <div><dt>Email</dt><dd>{detail.email}</dd></div>
      <div><dt>Joined</dt><dd><time dateTime={detail.createdAt}>{new Date(detail.createdAt).toLocaleString()}</time></dd></div>
      <div><dt>Followers</dt><dd>{detail.followers}</dd></div>
      <div><dt>Following</dt><dd>{detail.following}</dd></div>
      {detail.bio && <div className="admin-detail-bio"><dt>Bio</dt><dd>{detail.bio}</dd></div>}
    </dl>
  </section>;
}
