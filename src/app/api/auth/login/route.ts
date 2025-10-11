import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword, hashPassword } from '@/lib/auth';
import { rateLimit, buildRateLimitKey } from '@/lib/rateLimit';
import { LOGIN_RATE_LIMIT } from '@/lib/rateLimits';

export async function POST(request: NextRequest) {
  try {
    // Rate limiting - prevent brute force attacks
    const fwd = request.headers.get("x-forwarded-for") || "";
    const ip = fwd.split(",")[0].trim() || "unknown";
    const rateLimitKey = buildRateLimitKey(ip, "/api/auth/login", "POST");
    const rateLimitOk = await rateLimit(rateLimitKey, LOGIN_RATE_LIMIT.limit, LOGIN_RATE_LIMIT.windowSec);
    if (!rateLimitOk) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please try again later.' },
        { 
          status: 429,
          headers: { 'Retry-After': String(LOGIN_RATE_LIMIT.windowSec) },
        }
      );
    }

    const { password } = await request.json();

    if (!password) {
      return NextResponse.json(
        { error: 'Password is required' },
        { status: 400 }
      );
    }

    if (verifyPassword(password)) {
      // Create hashed token
      const authToken = await hashPassword(password);

      // Create response with cookie
      const response = NextResponse.json(
        { success: true },
        { status: 200 }
      );

      // Set cookie with the hashed password
      response.cookies.set('auth_token', authToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7, // 7 days
        path: '/',
      });

      return response;
    } else {
      return NextResponse.json(
        { error: 'Invalid password' },
        { status: 401 }
      );
    }
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

