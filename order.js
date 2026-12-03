const express = require("express");
const router = express.Router();

// ⚠️ BREAKING: added "refunded" — frontend STATUS_STYLES map does not handle this value
const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled", "refunded"];

// GET /api/v1/orders
router.get("/", (req, res) => {
  // ⚠️ BREAKING: response wrapper changed from { data: [...] } → { orders: [...] }
  res.json({
    orders: [
      {
        id: "ord_001",
        userId: "usr_123",
        status: "pending",
        // ⚠️ BREAKING: field renamed from "totalAmount" → "total"
        total: 59.98,
        items: [
          {
            productId: "prod_01",
            quantity: 2,
            // ⚠️ BREAKING: field renamed from "unitPrice" → "price"
            price: 29.99,
          },
        ],
        // ⚠️ BREAKING: field renamed from "createdAt" → "created_at"
        created_at: new Date().toISOString(),
      },
    ],
  });
});

// POST /api/v1/orders
router.post("/", (req, res) => {
  const { userId, items } = req.body;

  if (!userId || !Array.isArray(items)) {
    return res.status(400).json({ error: "userId and items[] are required" });
  }

  const order = {
    id: `ord_${Date.now()}`,
    userId,
    status: "pending",
    // ⚠️ BREAKING: was "totalAmount", now "total"; also reads "price" instead of "unitPrice"
    total: items.reduce((sum, i) => sum + i.price * i.quantity, 0),
    items,
    created_at: new Date().toISOString(),
  };

  // ⚠️ BREAKING: response wrapper changed from { data: order } → { order: order }
  res.status(201).json({ order });
});

// PATCH /api/v1/orders/:id/status
router.patch("/:id/status", (req, res) => {
  const { status } = req.body;

  if (!ORDER_STATUSES.includes(status)) {
    return res
      .status(400)
      .json({ error: `status must be one of: ${ORDER_STATUSES.join(", ")}` });
  }

  res.json({
    data: { id: req.params.id, status, updatedAt: new Date().toISOString() },
  });
});

const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];
// To this
const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled", "refunded"];

module.exports = router;
