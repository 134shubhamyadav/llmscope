import type { NextFunction, Request, Response } from 'express';
import { redactText } from './redactor.js';

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter with standard headers.
 * Designed for single-node/hackathon deployments without requiring Redis.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }, Math.max(30_000, options.windowMs));
  if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
  }

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const resetSec = Math.ceil((bucket.resetAt - now) / 1000);

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSec));

    if (bucket.count > options.maxRequests) {
      res.setHeader('Retry-After', String(Math.max(1, resetSec)));
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait before sending additional requests.',
        retryAfterSec: Math.max(1, resetSec),
      });
      return;
    }

    next();
  };
}

/**
 * Security headers middleware that remains compatible with embedded preview iframes.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
}

/**
 * Sanitizes any thrown error before sending to HTTP clients so secret keys,
 * internal file paths, or raw authorization headers can never leak.
 */
export function toSafeErrorMessage(err: unknown, fallback = 'Internal server error'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const { sanitized } = redactText(raw, true);
  return sanitized.slice(0, 400);
}
