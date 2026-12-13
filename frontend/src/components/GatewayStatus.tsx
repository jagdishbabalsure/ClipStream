import { useEffect, useState } from "react";
import { isGatewayReady } from "../services/status";

type Connection = "checking" | "connected" | "unavailable";

const messages: Record<Connection, string> = {
  checking: "Checking gateway…",
  connected: "Gateway connected.",
  unavailable: "The gateway could not be reached.",
};

export function GatewayStatus() {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Connection>("checking");

  useEffect(() => {
    const controller = new AbortController();
    isGatewayReady(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then((ready) => {
        if (!controller.signal.aborted) setStatus(ready ? "connected" : "unavailable");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("unavailable");
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <>
      <h1>Connection</h1>
      <section className="status-panel" aria-labelledby="gateway-heading">
        <h2 id="gateway-heading">API gateway</h2>
        <p role="status">{messages[status]}</p>
        <button type="button" disabled={status === "checking"} onClick={() => {
          setStatus("checking");
          setAttempt((previous) => previous + 1);
        }}>Check again</button>
      </section>
    </>
  );
}
