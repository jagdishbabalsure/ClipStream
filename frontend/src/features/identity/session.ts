type Access = { accessToken: string; username: string; expiresIn: number };
export type Profile = { id: string; username: string; displayName: string; bio: string; categoryIds: string[] };

export class SessionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

let accessToken: string | undefined;
let pendingRefresh: Promise<Access | null> | undefined;
const authListeners = new Set<() => void>();

export function onSessionChange(listener: () => void): () => void {
  authListeners.add(listener);
  return () => authListeners.delete(listener);
}

function notifySessionChange() {
  for (const listener of authListeners) listener();
}

function withCookieLock<T>(callback: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request("clipstream-session-cookie", callback) : callback();
}

async function request<T>(path: string, options: RequestInit = {}, timeoutMs = 10000): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new SessionError(problem?.detail ?? "The session request failed. Try again.", response.status);
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export function login(identifier: string, password: string, admin = false): Promise<Access> {
  return withCookieLock(async () => {
    const session = await request<Access>(admin ? "/api/auth/admin/login" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, password }),
    });
    accessToken = session.accessToken;
    notifySessionChange();
    return session;
  });
}

export function refresh(): Promise<Access | null> {
  if (!pendingRefresh) {
    pendingRefresh = withCookieLock(async () => {
      try {
        const session = await request<Access>("/api/auth/refresh", { method: "POST" });
        accessToken = session.accessToken;
        return session;
      } catch (error) {
        if (!(error instanceof SessionError) || error.status !== 401) throw error;
        accessToken = undefined;
        return null;
      }
    }).finally(() => { pendingRefresh = undefined; });
  }
  return pendingRefresh;
}

export function logout(): Promise<void> {
  return withCookieLock(async () => {
    await request<void>("/api/auth/logout", { method: "POST" });
    accessToken = undefined;
    notifySessionChange();
  });
}

export async function getProfile(): Promise<Profile | null> {
  if (!accessToken && !(await refresh())) return null;

  try {
    return await authorized<Profile>("/api/users/me");
  } catch (error) {
    if (error instanceof SessionError && error.status === 401) return null;
    throw error;
  }
}

export async function authorized<T>(path: string, options: RequestInit = {}, timeoutMs = 10000): Promise<T> {
  if (!accessToken && !(await refresh())) throw new SessionError("Sign in again.", 401);
  const send = () => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", "Bearer " + accessToken);
    return request<T>(path, { ...options, headers }, timeoutMs);
  };
  try {
    return await send();
  } catch (error) {
    if (!(error instanceof SessionError) || error.status !== 401) throw error;
    if (!(await refresh())) throw new SessionError("Sign in again.", 401);
    return send();
  }
}

export function saveProfile(displayName: string, bio: string): Promise<Profile> {
  return authorized("/api/users/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayName, bio }),
  });
}

export function saveInterests(categoryIds: string[]): Promise<Profile> {
  return authorized("/api/users/me/interests", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ categoryIds }),
  });
}
