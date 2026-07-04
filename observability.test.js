const express = require("express");
const request = require("supertest");

const {
  ALERT_REJECTION_COUNT,
  getRateLimitAlertCheck,
  observeRateLimitResponses,
  recordRateLimitEvent,
  resetRateLimitObservability,
  router: observabilityRouter,
} = require("./observability");
const orderRouter = require("./order");

describe("rate-limit observability", () => {
  beforeEach(() => {
    resetRateLimitObservability();
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    console.warn.mockRestore();
  });

  it("reports an ok Datadog alert check before rate-limit rejections happen", async () => {
    const app = express();
    app.use("/observability", observabilityRouter);

    const response = await request(app).get("/observability/rate-limit-alerts").expect(200);

    expect(response.body.data).toMatchObject({
      service: "ecom-backend-api",
      status: "ok",
      metricName: "ecom_backend_api.rate_limit.rejects",
      observed: {
        rateLimitRejections: 0,
        lastEventAt: null,
      },
      datadog: {
        monitorName: "ecom-backend-api rate-limit rejections",
      },
    });
    expect(response.body.data.datadog.query).toContain("sum(last_5m)");
  });

  it("exposes the rate-limit alert check from the orders router", async () => {
    const app = express();
    app.use("/api/v1/orders", orderRouter);

    const response = await request(app)
      .get("/api/v1/orders/observability/rate-limit-alerts")
      .expect(200);

    expect(response.body.data.status).toBe("ok");
    expect(response.body.data.datadog.tags).toContain("service:ecom-backend-api");
  });

  it("captures 429 responses for Datadog log-based metrics", async () => {
    const app = express();
    app.use(observeRateLimitResponses);
    app.get("/limited", (req, res) => {
      res.set("Retry-After", "60").status(429).json({ error: "too many requests" });
    });

    await request(app).get("/limited").expect(429);

    const check = getRateLimitAlertCheck();
    expect(check.status).toBe("warning");
    expect(check.observed.rateLimitRejections).toBe(1);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('"event":"rate_limit.rejected"'),
    );
  });

  it("raises alert status when rejection count reaches the alert threshold", () => {
    for (let count = 0; count < ALERT_REJECTION_COUNT; count += 1) {
      recordRateLimitEvent({ route: "/limited", method: "GET" });
    }

    const check = getRateLimitAlertCheck();

    expect(check.status).toBe("alert");
    expect(check.observed.rateLimitRejections).toBe(ALERT_REJECTION_COUNT);
  });
});
