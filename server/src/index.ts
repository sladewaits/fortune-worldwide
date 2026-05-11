import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import staticFiles from "@fastify/static";
import { nanoid } from "nanoid";
import { registerSocket, broadcast } from "./broadcast.js";
import { runTaskFromText } from "./tasks.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..", "..");
const clientDist = path.join(rootDir, "client", "dist");

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });
await app.register(websocket);

if (fs.existsSync(clientDist)) {
  await app.register(staticFiles, { root: clientDist, prefix: "/" });
}

app.get("/ws", { websocket: true }, (socket) => {
  registerSocket(socket);
  socket.send(JSON.stringify({ type: "hello", message: "Nova link established." }));
});

app.post("/api/command", async (req, reply) => {
  const body = req.body as { text?: string; source?: string };
  const text = typeof body?.text === "string" ? body.text : "";
  if (!text.trim()) {
    return reply.status(400).send({ error: "Missing text" });
  }
  const id = nanoid(10);
  const source = body?.source === "phone" ? "phone" : "local";
  broadcast({ type: "command_received", id, text, source });

  runTaskFromText(id, text).catch((err: Error) => {
    broadcast({ type: "task_error", id, error: err.message });
  });

  return { ok: true, id };
});

const mobilePage = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <title>Nova · Remote</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100dvh;
      background: radial-gradient(ellipse at top, #1a1a2e 0%, #0a0a12 50%);
      color: #e8f4ff;
      font-family: ui-sans-serif, system-ui, sans-serif;
      padding: 1.25rem;
    }
    h1 { font-size: 1.1rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #00e5ff; }
    textarea {
      width: 100%; min-height: 40vh; margin-top: 1rem;
      background: rgba(0, 240, 255, 0.06);
      border: 1px solid rgba(0, 240, 255, 0.25);
      border-radius: 12px; color: inherit; padding: 1rem; font-size: 16px;
    }
    button {
      width: 100%; margin-top: 1rem; padding: 1rem;
      background: linear-gradient(135deg, #00c8ff, #a855f7);
      border: none; border-radius: 12px;
      color: #0a0a12; font-weight: 700; font-size: 1rem;
    }
    .status { margin-top: 0.75rem; font-size: 0.85rem; opacity: 0.85; }
  </style>
</head>
<body>
  <h1>Nova uplink</h1>
  <p style="opacity:0.75;font-size:0.9rem">Send text to your Mac. Same Wi‑Fi as the computer running Nova.</p>
  <textarea id="t" placeholder="e.g. Create project Lunar dashboard"></textarea>
  <button type="button" id="b">Transmit</button>
  <p class="status" id="s"></p>
  <script>
    const s = document.getElementById('s');
    document.getElementById('b').onclick = async () => {
      const text = document.getElementById('t').value.trim();
      if (!text) return;
      s.textContent = 'Sending…';
      try {
        const r = await fetch('/api/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, source: 'phone' })
        });
        const j = await r.json();
        s.textContent = r.ok ? 'Queued on Mac: ' + (j.id || 'ok') : (j.error || r.status);
      } catch (e) {
        s.textContent = 'Network error — use http://YOUR_MAC_IP:' + location.port + '/m';
      }
    };
  </script>
</body>
</html>`;

app.get("/m", async (_req, reply) => {
  reply.type("text/html").send(mobilePage);
});

function lanUrl(port: number) {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const k of Object.keys(nets)) {
    for (const n of nets[k] || []) {
      if (n.family === "IPv4" && !n.internal) ips.push(n.address);
    }
  }
  return ips.map((ip) => `http://${ip}:${port}/m`);
}

const port = Number(process.env.PORT || 3847);
const host = process.env.HOST || "0.0.0.0";

try {
  await app.listen({ port, host });
  const urls = lanUrl(port);
  app.log.info(`Nova UI (dev): Vite on separate port | API + mobile: :${port}`);
  app.log.info(`Phone uplink page: ${urls.length ? urls.join(" | ") : `http://127.0.0.1:${port}/m`}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
