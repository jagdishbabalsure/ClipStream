export type RegisterAccount = {
  username: string;
  email: string;
  password: string;
};

export type PublicProfile = {
  id: string;
  username: string;
  displayName: string;
};

export class RegistrationError extends Error {}

export async function registerAccount(account: RegisterAccount): Promise<PublicProfile> {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    headers: { Accept: "application/json, application/problem+json", "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify(account),
  });

  if (!response.ok) {
    if (response.status === 409) {
      throw new RegistrationError("That username or email is already registered.");
    }
    if (response.status === 400) {
      const problem: unknown = await response.json().catch(() => null);
      const detail = problem && typeof problem === "object" && "detail" in problem ? problem.detail : null;
      throw new RegistrationError(typeof detail === "string" ? detail : "Check the registration fields.");
    }
    if (response.status === 429) {
      throw new RegistrationError("Too many attempts. Try again in a minute.");
    }
    throw new RegistrationError("Registration is temporarily unavailable. Try again.");
  }

  const profile: unknown = await response.json();
  if (!profile || typeof profile !== "object" || !("id" in profile) || typeof profile.id !== "string"
      || !("username" in profile) || typeof profile.username !== "string"
      || !("displayName" in profile) || typeof profile.displayName !== "string") {
    throw new RegistrationError("The server returned an unexpected response. Try again.");
  }
  return { id: profile.id, username: profile.username, displayName: profile.displayName };
}
