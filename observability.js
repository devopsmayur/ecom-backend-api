const express = require("express");

const router = express.Router();

const SERVICE_NAME = "ecom-backend-api";
const RATE_LIMIT_METRIC = "ecom_backend_api.rate_limit.rejects";
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const WARNING_REJECTION_COUNT = 1;
const ALERT_REJECTION_COUNT = 10;

const rateLimitEvents = [];

function toTimestamp(value) {
  if (value instanceof Date) {
    return value;
  }

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return new Date();
  }

  return timestamp;
}

function pruneRateLimitEvents(now = new Date()) {
  const cutoff = now.getTime() - RATE_LIMIT_WINDOW_MS;

  while (rateLimitEvents.length > 0 && rateLimitEvents[0].timestamp.getTime() < cutoff) {
    rateLimitEvents.shift();
  }
}

function getRouteName(req) {
  if (req.route && req.route.path) {
    return `${req.baseUrl || ""}${req.route.path}`;
  }

  return (req.originalUrl || req.url || "unknown").split("?")[0];
}

function recordRateLimitEvent({ route, method = "UNKNOWN", retryAfterSeconds, timestamp = new Date() }) {
  const normalizedTimestamp = toTimestamp(timestamp);
  const event = {
    route: route || "unknown",
    method,
    retryAfterSeconds,
    timestamp: normalizedTimestamp,
  };

  rateLimitEvents.push(event);
  pruneRateLimitEvents(normalizedTimestamp);

  return event;
}

function observeRateLimitResponses(req, res, next) {
  res.on("finish", () => {
    if (res.statusCode !== 429) {
      return;
    }

    const retryAfterHeader = Number(res.getHeader("Retry-After"));
    const event = recordRateLimitEvent({
      route: getRouteName(req),
      method: req.method,
      retryAfterSeconds: Number.isFinite(retryAfterHeader) ? retryAfterHeader : undefined,
    });

    console.warn(
      JSON.stringify({
        level: "warn",
        service: SERVICE_NAME,
        event: "rate_limit.rejected",
        metric: RATE_LIMIT_METRIC,
        route: event.route,
        method: event.method,
        retryAfterSeconds: event.retryAfterSeconds,
        timestamp: event.timestamp.toISOString(),
      }),
    );
  });

  next();
}

function getRateLimitAlertCheck({ now = new Date() } = {}) {
  const checkedAt = toTimestamp(now);
  pruneRateLimitEvents(checkedAt);

  const windowStartedAt = new Date(checkedAt.getTime() - RATE_LIMIT_WINDOW_MS);
  const recentEvents = rateLimitEvents.filter((event) => event.timestamp >= windowStartedAt);
  const rateLimitRejections = recentEvents.length;
  const lastEvent = recentEvents[recentEvents.length - 1];
  const status =
    rateLimitRejections >= ALERT_REJECTION_COUNT
      ? "alert"
      : rateLimitRejections >= WARNING_REJECTION_COUNT
        ? "warning"
        : "ok";

  return {
    service: SERVICE_NAME,
    status,
    metricName: RATE_LIMIT_METRIC,
    checkedAt: checkedAt.toISOString(),
    windowSeconds: RATE_LIMIT_WINDOW_MS / 1000,
    thresholds: {
      warningCount: WARNING_REJECTION_COUNT,
      alertCount: ALERT_REJECTION_COUNT,
    },
    observed: {
      rateLimitRejections,
      windowStartedAt: windowStartedAt.toISOString(),
      lastEventAt: lastEvent ? lastEvent.timestamp.toISOString() : null,
    },
    datadog: {
      monitorName: `${SERVICE_NAME} rate-limit rejections`,
      query: `sum(last_5m):sum:${RATE_LIMIT_METRIC}{service:${SERVICE_NAME}}.as_count() >= ${ALERT_REJECTION_COUNT}`,
      tags: [`service:${SERVICE_NAME}`, "alert_type:rate_limit"],
    },
  };
}

function resetRateLimitObservability() {
  rateLimitEvents.length = 0;
}

router.get("/rate-limit-alerts", (req, res) => {
  res.json({ data: getRateLimitAlertCheck() });
});

module.exports = {
  ALERT_REJECTION_COUNT,
  RATE_LIMIT_METRIC,
  RATE_LIMIT_WINDOW_MS,
  SERVICE_NAME,
  WARNING_REJECTION_COUNT,
  getRateLimitAlertCheck,
  observeRateLimitResponses,
  recordRateLimitEvent,
  resetRateLimitObservability,
  router,
};
