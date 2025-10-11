import type { NextRequest } from "next/server";
import { redis } from "@/lib/redis";
import { rateLimit, buildRateLimitKey } from "@/lib/rateLimit";
import { EVENTS_RATE_LIMIT } from "@/lib/rateLimits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sseChunk(data: string, event?: string) {
  const ln = event ? `event: ${event}\n` : "";
  return new TextEncoder().encode(`${ln}data: ${data}\n\n`);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await params;
  
  // Rate limiting
  const fwd = req.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0].trim() || "unknown";
  const rateLimitKey = buildRateLimitKey(ip, `/api/rooms/${roomId}/events`, "GET");
  const rateLimitOk = await rateLimit(rateLimitKey, EVENTS_RATE_LIMIT.limit, EVENTS_RATE_LIMIT.windowSec);
  if (!rateLimitOk) {
    return new Response("Too Many Requests", { 
      status: 429,
      headers: { 'Retry-After': String(EVENTS_RATE_LIMIT.windowSec) },
    });
  }

  const channel = `webrtc:room:${roomId}`;

  // Dedicated SUB client
  const sub = redis.duplicate({ lazyConnect: true, maxRetriesPerRequest: null });
  await sub.connect();

  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controllerRef = controller;

      // Attach handler BEFORE subscribe
      sub.on("message", (_ch, message) => {
        try {
          // Optional server log
          // console.log(`[events] -> room=${roomId} message=${message}`);
          controller.enqueue(sseChunk(message));
        } catch (e) {
          // ignore write after close
        }
      });

      await sub.subscribe(channel);

      // Send initial hello (so the client sees something immediately)
      controller.enqueue(sseChunk(JSON.stringify({ ok: true }), "hello"));

      // Heartbeat (keeps proxies from buffering/closing)
      const hb = setInterval(() => {
        try { controller.enqueue(sseChunk("{}", "ping")); } catch {}
      }, 15000);

      // Close on client abort
      req.signal.addEventListener("abort", async () => {
        clearInterval(hb);
        try { await sub.unsubscribe(channel); } catch {}
        try { await sub.quit(); } catch {}
        try { controller.close(); } catch {}
      });
    },
    cancel: async () => {
      try { await sub.unsubscribe(channel); } catch {}
      try { await sub.quit(); } catch {}
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
      // Helpful for phone/LAN dev; remove or tighten in prod
      "Access-Control-Allow-Origin": "*",
    },
  });
}
