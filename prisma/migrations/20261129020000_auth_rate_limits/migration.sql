-- Durable fixed-window rate limiting for public authentication endpoints.
CREATE TABLE "auth_rate_limit_buckets" (
  "bucketKey" TEXT NOT NULL,
  "hits" INTEGER NOT NULL DEFAULT 0,
  "windowStartedAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "auth_rate_limit_buckets_pkey" PRIMARY KEY ("bucketKey")
);
CREATE INDEX "auth_rate_limit_buckets_expiresAt_idx" ON "auth_rate_limit_buckets"("expiresAt");
