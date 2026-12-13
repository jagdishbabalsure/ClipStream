import { ClipDetailsScreen } from "../features/feed/ClipDetailsScreen";
import { SavedClipsScreen } from "../features/feed/SavedClipsScreen";
import { AdminScreen } from "../features/admin/AdminScreen";
import { HomeFeed } from "../features/feed/HomeFeed";
import { ArrowLeft, Bookmark, Home, Menu, Play, Plus, Search, ShieldCheck, Upload, UserPlus, UserRound, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useMatch, useNavigate, useSearchParams } from "react-router-dom";
import { GatewayStatus } from "../components/GatewayStatus";
import { UploadScreen } from "../features/upload/UploadScreen";
import { CreatorScreen } from "../features/identity/CreatorScreen";
import { AccountScreen } from "../features/identity/AccountScreen";
import { RegisterScreen } from "../features/identity/RegisterScreen";
import { useViewer } from "../features/identity/useViewer";

export function App() {
  const admin = useMatch("/admin/*");
  if (admin) return <div className="admin-shell">
    <header className="admin-header">
      <div className="admin-brand-group">
        <span className="admin-brand-mark" aria-hidden><ShieldCheck size={18} /></span>
        <span className="brand">ClipStream Admin</span>
      </div>
      <Link className="inline-link admin-back-link" to="/">
        <ArrowLeft size={16} aria-hidden /> Back to ClipStream
      </Link>
    </header>
    <main className="admin-content"><AdminScreen /></main>
  </div>;
  return <UserShell />;
}

function UserShell() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [navExpanded, setNavExpanded] = useState(false);
  const [searchDraft, setSearchDraft] = useState(searchParams.get("q") ?? "");
  const { viewer } = useViewer();

  useEffect(() => {
    setSearchDraft(searchParams.get("q") ?? "");
  }, [searchParams]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchDraft.trim();
    navigate(query ? "/?q=" + encodeURIComponent(query) : "/");
  }

  return (
    <div className={navExpanded ? "yt-shell nav-expanded" : "yt-shell"}>
      <header className="yt-topbar">
        <div className="yt-topbar-left">
          <button type="button" className="yt-menu-btn" aria-label="Toggle navigation"
            aria-expanded={navExpanded} onClick={() => setNavExpanded(open => !open)}>
            <Menu size={20} aria-hidden />
          </button>
          <Link className="brand" to="/">
            <span className="brand-mark"><Play fill="currentColor" size={15} aria-hidden /></span>
            <span>ClipStream</span>
          </Link>
        </div>

        <form className="yt-search" role="search" onSubmit={submitSearch}>
          <div className="yt-search-input-wrap">
            <label htmlFor="clipstream-search-input" className="sr-only">Find clips</label>
            <input id="clipstream-search-input" type="search" name="query" value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              maxLength={100} placeholder="Search clips, categories, or #hashtags" />
            {searchDraft && <button type="button" className="yt-search-clear" aria-label="Clear search"
              onClick={() => { setSearchDraft(""); if (searchParams.get("q")) navigate("/"); }}>
              <X size={16} aria-hidden />
            </button>}
          </div>
          <button type="submit" className="yt-search-btn" aria-label="Search">
            <Search size={18} aria-hidden />
          </button>
        </form>

        <div className="yt-topbar-right">
          <Link className="yt-create-pill" to="/upload" aria-label="Create short">
            <Plus size={18} aria-hidden />
            <span>Create</span>
          </Link>
          <Link className="yt-avatar-pill" to="/account" aria-label="Your profile">
            {viewer ? <span className="yt-avatar-initial" aria-hidden>{viewer.displayName.slice(0, 1).toUpperCase()}</span>
              : <UserRound size={18} aria-hidden />}
          </Link>
        </div>
      </header>

      <div className="yt-body">
        <aside className="sidebar">
          <nav aria-label="Main navigation">
            <NavLink end to="/"><Home size={20} aria-hidden /> <span>Home</span></NavLink>
            {!viewer && <NavLink to="/register"><UserPlus size={20} aria-hidden /> <span>Create account</span></NavLink>}
            <NavLink className="nav-upload" to="/upload"><Upload size={20} aria-hidden /> <span>Upload</span></NavLink>
            <NavLink to="/account"><UserRound size={20} aria-hidden /> <span>Account</span></NavLink>
            <NavLink to="/saved"><Bookmark size={20} aria-hidden /> <span>Saved</span></NavLink>
          </nav>
        </aside>
        <main id="main" className="content">
          <Routes>
            <Route path="/" element={<HomeFeed />} />
            <Route path="/register" element={<RegisterScreen />} />
            <Route path="/upload" element={<UploadScreen />} />
            <Route path="/account" element={<AccountScreen />} />
            <Route path="/saved" element={<SavedClipsScreen />} />
            <Route path="/creators/:id" element={<CreatorScreen />} />
            <Route path="/clips/:id" element={<ClipDetailsScreen />} />

            <Route path="/status" element={<GatewayStatus />} />
            <Route path="*" element={
              <>
                <h1>Page unavailable</h1>
                <Link className="inline-link" to="/">Return to Home</Link>
              </>
            } />
          </Routes>
        </main>
      </div>
    </div>
  );
}
