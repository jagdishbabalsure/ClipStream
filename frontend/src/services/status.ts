export async function isGatewayReady(signal: AbortSignal): Promise<boolean> {
  const response = await fetch("/api/status", {
    signal,
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) return false;
  const body: unknown = await response.json();
  return typeof body === "object" && body !== null && "status" in body && body.status === "UP";
}
