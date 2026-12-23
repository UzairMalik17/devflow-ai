import { RateLimiterRedis } from "rate-limiter-flexible";

import { redisConnection } from "./redis";

export const ingestionRateLimiter = new RateLimiterRedis({
  storeClient: redisConnection,
  keyPrefix: "devflow:rate-limit:ingestion",
  points: 3,
  duration: 600,
});

export const messagingRateLimiter = new RateLimiterRedis({
  storeClient: redisConnection,
  keyPrefix: "devflow:rate-limit:messaging",
  points: 10,
  duration: 60,
});
