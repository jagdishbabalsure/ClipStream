import { UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authorized, getProfile, SessionError } from "../identity/session";

type PublicCreator = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
};

const creatorCache = new Map<string, PublicCreator>();

export function ShortCreator({ creatorId }: { creatorId: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [creator, setCreator] = useState<PublicCreator | undefined>(() => creatorCache.get(creatorId));
  const [viewerId, setViewerId] = useState<string | null>();
  const [following, setFollowing] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    if (!creatorCache.has(creatorId)) {
      fetch("/api/users/" + encodeURIComponent(creatorId), { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<PublicCreator>) : null))
        .then((data) => {
          if (active && data) {
            creatorCache.set(creatorId, data);
            setCreator(data);
          }
        })
        .catch(() => {});
    }

    getProfile()
      .then(async (me) => {
        if (!active) return;
        setViewerId(me?.id ?? null);
        if (me && me.id !== creatorId) {
          try {
            const rel = await authorized<{ following: boolean }>(
              "/api/users/" + encodeURIComponent(creatorId) + "/follow",
            );
            if (active) setFollowing(rel.following);
          } catch {
            // Keep default unfollowed state if relationship lookup fails.
          }
        }
      })
      .catch(() => {
        if (active) setViewerId(null);
      });

    return () => {
      active = false;
    };
  }, [creatorId]);

  async function toggleFollow() {
    if (pending) return;
    if (!viewerId) {
      navigate("/account", { state: { returnTo: location.pathname + location.search } });
      return;
    }
    setPending(true);
    try {
      const result = await authorized<{ following: boolean }>(
        "/api/users/" + encodeURIComponent(creatorId) + "/follow",
        { method: following ? "DELETE" : "PUT" },
      );
      setFollowing(result.following);
    } catch (failure) {
      if (failure instanceof SessionError && failure.status === 401) {
        setViewerId(null);
        navigate("/account", { state: { returnTo: location.pathname + location.search } });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="short-creator-row">
      <Link className="short-creator-link" to={"/creators/" + creatorId} aria-label="View creator">
        <span className="short-creator-avatar" aria-hidden>
          {creator?.avatarUrl ? <img src={creator.avatarUrl} alt="" /> : <UserRound size={16} />}
        </span>
        <span className="short-creator-handle">
          {creator ? "@" + creator.username : "View creator"}
        </span>
      </Link>
      {viewerId !== creatorId && (
        <button
          type="button"
          className={following ? "short-follow-pill is-following" : "short-follow-pill"}
          aria-pressed={following}
          disabled={pending}
          onClick={() => void toggleFollow()}
        >
          {following ? "Following" : "Follow"}
        </button>
      )}
    </div>
  );
}
