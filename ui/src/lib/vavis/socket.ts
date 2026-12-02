// Připojení stránky k jádru přes WebSocket /ws (výpadek → drží poslední snímek, nový pokus každé 2 s).
import { applySnapshot, setLink } from "./store";
import { isTauri, serverOrigin } from "./actions";

export const RECONNECT_MS = 2000;

export function connectVavis(): () => void {
  let ws: WebSocket | null = null;
  let timer: number | null = null;
  let disposed = false;

  const retry = () => {
    if (!disposed) timer = window.setTimeout(open, RECONNECT_MS);
  };

  const open = async () => {
    if (disposed) return;
    setLink("connecting");
    let url: string;
    if (isTauri()) {
      const origin = await serverOrigin().catch(() => null);
      if (!origin) return retry();
      url = origin.replace(/^http/, "ws") + "/ws";
    } else {
      url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
    }
    if (disposed) return;
    ws = new WebSocket(url);
    ws.onmessage = (ev) => applySnapshot(String(ev.data));
    ws.onclose = () => {
      if (disposed) return;
      setLink("closed");
      retry();
    };
    ws.onerror = () => ws?.close();
  };

  void open();
  return () => {
    disposed = true;
    if (timer) window.clearTimeout(timer);
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  };
}
