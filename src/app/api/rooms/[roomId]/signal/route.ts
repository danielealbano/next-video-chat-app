import type { NextRequest } from "next/server";
import { redis } from "@/lib/redis";
import { rateLimit, buildRateLimitKey } from "@/lib/rateLimit";
import { SIGNAL_RATE_LIMIT } from "@/lib/rateLimits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SIZE = 32 * 1024; // 32KB

export async function POST(req: NextRequest, { params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  
  // Rate limiting
  const fwd = req.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0].trim() || "unknown";
  const rateLimitKey = buildRateLimitKey(ip, `/api/rooms/${roomId}/signal`, "POST");
  const rateLimitOk = await rateLimit(rateLimitKey, SIGNAL_RATE_LIMIT.limit, SIGNAL_RATE_LIMIT.windowSec);
  if (!rateLimitOk) {
    return new Response("Too Many Requests", { 
      status: 429,
      headers: { 'Retry-After': String(SIGNAL_RATE_LIMIT.windowSec) },
    });
  }

  const channel = `webrtc:room:${roomId}`;

  const body = await req.text();
  if (body.length > MAX_SIZE) return new Response("Payload too large", { status: 413 });

  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  if (typeof msg?.type !== "string" || typeof msg?.from !== "string") {
    return new Response("Invalid signal", { status: 400 });
  }

  const envelope = {
    roomId,
    type: msg.type as string,
    from: msg.from as string,
    to: (msg.to as string | null | undefined) ?? null,
    payload: (msg.payload as Record<string, unknown> | undefined) ?? {},
    ts: Date.now(),
  };

  console.log(`[signal] room=${roomId} type=${envelope.type} from=${envelope.from} to=${envelope.to ?? "null"}`);
  await redis.publish(channel, JSON.stringify(envelope));
  return new Response("ok");
}
