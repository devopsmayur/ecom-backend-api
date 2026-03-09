const express = require("express");
const router = express.Router();

const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];

// GET /api/v1/orders
router.get("/", (req, res) => {
  res.json({
    data: [
      {
        id: "ord_001",
        userId: "usr_123",
        status: "pending",
        totalAmount: 59.98,
        items: [{ productId: "prod_01", quantity: 2, unitPrice: 29.99 }],
        createdAt: new Date().toISOString(),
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
    totalAmount: items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
    items,
    createdAt: new Date().toISOString(),
  };

  res.status(201).json({ data: order });
});

// PATCH /api/v1/orders/:id/status
router.patch("/:id/status", (req, res) => {
  const { status } = req.body;

  if (!ORDER_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${ORDER_STATUSES.join(", ")}` });
  }

  res.json({ data: { id: req.params.id, status, updatedAt: new Date().toISOString() } });
});

const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];
// To this
const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled", "refunded"];

module.exports = router;
