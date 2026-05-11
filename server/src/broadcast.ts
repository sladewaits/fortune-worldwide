import type { WebSocket } from "ws";

export type NovaEvent =
  | { type: "command_received"; id: string; text: string; source: string }
  | { type: "log"; id: string; level: "info" | "warn" | "error" | "success"; message: string }
  | { type: "task_done"; id: string; summary: string }
  | { type: "task_error"; id: string; error: string };

const sockets = new Set<WebSocket>();

export function registerSocket(ws: WebSocket) {
  sockets.add(ws);
  ws.on("close", () => sockets.delete(ws));
}

export function broadcast(event: NovaEvent) {
  const raw = JSON.stringify(event);
  for (const ws of sockets) {
    if (ws.readyState === 1) ws.send(raw);
  }
}
