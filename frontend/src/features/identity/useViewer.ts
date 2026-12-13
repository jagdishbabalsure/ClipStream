import { useEffect, useState } from "react";
import { getProfile, onSessionChange, type Profile } from "./session";

export function useViewer() {
  const [viewer, setViewer] = useState<Profile | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const sync = () => {
      getProfile()
        .then(profile => {
          if (active) { setFailed(false); setViewer(profile); }
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    };
    sync();
    const unsubscribe = onSessionChange(sync);
    return () => { active = false; unsubscribe(); };
  }, []);
  return { viewer, failed };
}
