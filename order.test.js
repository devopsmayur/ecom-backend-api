const express = require("express");
const request = require("supertest");
const orderRouter = require("./order");

function createApp() {
  const app = express();

  app.use(express.json());
  app.use("/", orderRouter);

  return app;
}

describe("orders router", () => {
  it("ignores client-supplied unitPrice and computes totals from the catalog", async () => {
    const response = await request(createApp())
      .post("/")
      .send({
        userId: "usr_123",
        items: [{ productId: "prod_01", quantity: 2, unitPrice: 0.01 }],
      })
      .expect(201);

    expect(response.body).toEqual({
      data: expect.objectContaining({
        userId: "usr_123",
        status: "pending",
        totalAmount: 59.98,
        items: [{ productId: "prod_01", quantity: 2, unitPrice: 29.99 }],
      }),
    });
  });

  it("computes valid multi-item order totals", async () => {
    const response = await request(createApp())
      .post("/")
      .send({
        userId: "usr_123",
        items: [
          { productId: "prod_01", quantity: 1 },
          { productId: "prod_02", quantity: 2 },
        ],
      })
      .expect(201);

    expect(response.body.data.totalAmount).toBe(68.99);
    expect(response.body.data.items).toEqual([
      { productId: "prod_01", quantity: 1, unitPrice: 29.99 },
      { productId: "prod_02", quantity: 2, unitPrice: 19.5 },
    ]);
  });

  it("rejects empty item arrays with field-level details", async () => {
    const response = await request(createApp())
      .post("/")
      .send({ userId: "usr_123", items: [] })
      .expect(400);

    expect(response.body).toEqual({
      error: "Invalid order payload",
      details: [{ field: "items", message: "items must include at least one item" }],
    });
  });

  it("rejects missing and unknown product IDs with field-level details", async () => {
    const response = await request(createApp())
      .post("/")
      .send({
        userId: "usr_123",
        items: [
          { quantity: 1 },
          { productId: "prod_missing", quantity: 1 },
        ],
      })
      .expect(400);

    expect(response.body).toEqual({
      error: "Invalid order payload",
      details: [
        { field: "productId", index: 0, message: "productId is required" },
        { field: "productId", index: 1, message: "productId must reference a known product" },
      ],
    });
  });

  it("rejects invalid quantities with field-level details", async () => {
    const response = await request(createApp())
      .post("/")
      .send({
        userId: "usr_123",
        items: [
          { productId: "prod_01", quantity: -1 },
          { productId: "prod_01", quantity: 0 },
          { productId: "prod_01", quantity: 1.5 },
          { productId: "prod_01", quantity: orderRouter.MAX_ITEM_QUANTITY + 1 },
        ],
      })
      .expect(400);

    expect(response.body).toEqual({
      error: "Invalid order payload",
      details: [
        { field: "quantity", index: 0, message: "quantity must be at least 1" },
        { field: "quantity", index: 1, message: "quantity must be at least 1" },
        { field: "quantity", index: 2, message: "quantity must be an integer" },
        {
          field: "quantity",
          index: 3,
          message: `quantity must be no more than ${orderRouter.MAX_ITEM_QUANTITY}`,
        },
      ],
    });
  });

  it("rejects missing userId and non-array items with field-level details", async () => {
    const response = await request(createApp())
      .post("/")
      .send({ items: "not-an-array" })
      .expect(400);

    expect(response.body).toEqual({
      error: "Invalid order payload",
      details: [
        { field: "userId", message: "userId is required" },
        { field: "items", message: "items must be an array" },
      ],
    });
  });
});
