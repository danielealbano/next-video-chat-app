/**
 * Rate limiting configuration constants.
 * Each API route should import the appropriate config and apply rate limiting.
 */

export interface RateLimitConfig {
  limit: number;      // Maximum number of requests
  windowSec: number;  // Time window in seconds
}

// Authentication endpoints - strict limits to prevent brute force
export const LOGIN_RATE_LIMIT: RateLimitConfig = {
  limit: 5,
  windowSec: 900, // 5 attempts per 15 minutes
};

export const LOGOUT_RATE_LIMIT: RateLimitConfig = {
  limit: 10,
  windowSec: 60, // 10 per minute
};

// WebRTC signaling - high frequency, needs higher limit
export const SIGNAL_RATE_LIMIT: RateLimitConfig = {
  limit: 200,
  windowSec: 10, // 200 per 10 seconds
};

// SSE events endpoint - long-lived connections, moderate limit
export const EVENTS_RATE_LIMIT: RateLimitConfig = {
  limit: 5,
  windowSec: 60, // 5 connections per minute
};

// Default rate limit for general API routes
export const DEFAULT_API_RATE_LIMIT: RateLimitConfig = {
  limit: 60,
  windowSec: 60, // 60 per minute
};
