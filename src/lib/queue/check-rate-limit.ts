import { NextResponse } from "next/server";
import type { RateLimiterRedis } from "rate-limiter-flexible";

export async function checkRateLimit(limiter: RateLimiterRedis, key: string) {
  try {
    await limiter.consume(key);

    return null;
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error("Rate limiter error:", error);

      return NextResponse.json(
        { error: "Rate limiting service temporarily unavailable." },
        { status: 503 },
      );
    }

    const result = error as { msBeforeNext: number };

    const retryAfter = Math.max(1, Math.ceil(result.msBeforeNext / 1000));

    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
        },
      },
    );
  }
}

export function getClientIp(request: Request): string {
  const ip =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  return ip || "unknown";
}
