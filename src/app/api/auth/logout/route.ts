import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, buildRateLimitKey } from '@/lib/rateLimit';
import { LOGOUT_RATE_LIMIT } from '@/lib/rateLimits';

export async function POST(request: NextRequest) {
  // Rate limiting
  const fwd = request.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0].trim() || "unknown";
  const rateLimitKey = buildRateLimitKey(ip, "/api/auth/logout", "POST");
  const rateLimitOk = await rateLimit(rateLimitKey, LOGOUT_RATE_LIMIT.limit, LOGOUT_RATE_LIMIT.windowSec);
  if (!rateLimitOk) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { 
        status: 429,
        headers: { 'Retry-After': String(LOGOUT_RATE_LIMIT.windowSec) },
      }
    );
  }

  const response = NextResponse.json(
    { success: true },
    { status: 200 }
  );

  // Clear the auth token cookie
  response.cookies.delete('auth_token');

  return response;
}

