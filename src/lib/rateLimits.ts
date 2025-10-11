/**
 * Rate limiting configuration constants.
 * Each API route should import the appropriate config and apply rate limiting.
 */

export interface RateLimitConfig {
  limit: number;      // Maximum number of requests
  windowSec: number;  // Time window in seconds
}

// Authentication endpoints - relaxed limits
export const LOGIN_RATE_LIMIT: RateLimitConfig = {
  limit: 20,
  windowSec: 900, // 20 attempts per 15 minutes
};

export const LOGOUT_RATE_LIMIT: RateLimitConfig = {
  limit: 30,
  windowSec: 60, // 30 per minute
};

// WebRTC signaling - high frequency, needs higher limit
export const SIGNAL_RATE_LIMIT: RateLimitConfig = {
  limit: 500,
  windowSec: 10, // 500 per 10 seconds
};

// SSE events endpoint - long-lived connections, very relaxed limit
export const EVENTS_RATE_LIMIT: RateLimitConfig = {
  limit: 100,
  windowSec: 60, // 100 connections per minute
};

// Default rate limit for general API routes
export const DEFAULT_API_RATE_LIMIT: RateLimitConfig = {
  limit: 200,
  windowSec: 60, // 200 per minute
};
