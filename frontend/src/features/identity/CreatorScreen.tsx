import { UserRound } from "lucide-react";
import { HomeFeed } from "../feed/HomeFeed";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { authorized, getProfile, SessionError } from "./session";

type Creator = {
  id: string; username: string; displayName: string; bio: string; avatarUrl?: string;
  followers: number; following: number;
};
type Relationship = { following: boolean };

export function CreatorScreen() {
  const { id } = useParams();
  const [creator, setCreator] = useState<Creator>();
  const [following, setFollowing] = useState(false);
  const [viewer, setViewer] = useState<string | null>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const path = "/api/users/" + encodeURIComponent(id ?? "");

  useEffect(() => {
    let active = true;
    setCreator(undefined);
    setFollowing(false);
    setViewer(undefined);
    setError("");

    async function load() {
      try {
        const response = await fetch(path, { cache: "no-store" });
        if (!response.ok) throw new Error("Creator profile unavailable.");
        const result: Creator = await response.json();
        if (active) setCreator(result);
        const current = await getProfile();
        if (current && current.id !== result.id) {
          const relationship = await authorized<Relationship>(path + "/follow");
          if (active) setFollowing(relationship.following);
        }
        if (active) setViewer(current?.id ?? null);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Could not load creator.");
      }
    }

    void load();
    return () => { active = false; };
  }, [path]);

  async function changeFollow() {
    setPending(true);
    setError("");
    try {
      const result = await authorized<Relationship>(path + "/follow", { method: following ? "DELETE" : "PUT" });
      setFollowing(result.following);
      const response = await fetch(path, { cache: "no-store" });
      if (response.ok) setCreator(await response.json());
    } catch (failure) {
      if (failure instanceof SessionError && failure.status === 401) setViewer(null);
      else setError("Could not update your follow.");
    } finally {
      setPending(false);
    }
  }

  if (!creator) return error ? <p role="alert">{error}</p> : <p className="ui-loading" role="status">Loading creator…</p>;
  return <>
    <section className="status-panel creator-hero">
      <div className="creator-hero-top">
        {creator.avatarUrl
          ? <img className="creator-avatar" src={creator.avatarUrl} alt="" />
          : <span className="creator-avatar creator-avatar-fallback" aria-hidden><UserRound size={34} /></span>}
        <div className="creator-hero-meta">
          <h1>{creator.displayName}</h1>
          <p className="creator-handle">@{creator.username}</p>
          <p className="creator-stats">{creator.followers} followers · {creator.following} following</p>
        </div>
      </div>
      {creator.bio && <p className="creator-bio">{creator.bio}</p>}
      <div className="creator-hero-actions">
        {viewer === creator.id && <Link className="inline-link" to="/account">Edit your profile</Link>}
        {viewer === null && <Link className="inline-link" to="/account">Sign in to follow</Link>}
        {viewer && viewer !== creator.id && <button type="button" disabled={pending}
          aria-pressed={following} onClick={() => void changeFollow()}>{following ? "Unfollow" : "Follow"}</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
    <HomeFeed key={creator.id} creatorId={creator.id} />
  </>;
}
