import type { NextRequest } from "next/server";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SIZE = 32 * 1024; // 32KB

async function rateLimit(key: string, limit: number, windowSec: number) {
  const tx = redis.multi();
  tx.incr(key);
  tx.expire(key, windowSec);
  const res = await tx.exec(); // [[null, count], [null, 1]]
  const count = Number(res?.[0]?.[1] ?? 0);
  return count <= limit;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const fwd = req.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0].trim() || "ip:unknown";

  const ok = await rateLimit(`rl:${ip}`, 200, 10);
  if (!ok) return new Response("Too Many Requests", { status: 429 });

  const channel = `webrtc:room:${roomId}`;

  const body = await req.text();
  if (body.length > MAX_SIZE) return new Response("Payload too large", { status: 413 });

  let msg: any;
  try {
    msg = JSON.parse(body);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  if (typeof msg?.type !== "string" || typeof msg?.from !== "string") {
    return new Response("Invalid signal", { status: 400 });
  }

  const envelope = {
    roomId,
    type: msg.type,
    from: msg.from,
    to: msg.to ?? null,
    payload: msg.payload ?? {},
    ts: Date.now(),
  };

  console.log(`[signal] room=${roomId} type=${envelope.type} from=${envelope.from} to=${envelope.to ?? "null"}`);
  await redis.publish(channel, JSON.stringify(envelope));
  return new Response("ok");
}
