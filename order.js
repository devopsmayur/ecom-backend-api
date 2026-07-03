const express = require("express");
const { getProduct } = require("./catalog");
const router = express.Router();

const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];
const MAX_ITEM_QUANTITY = 100;

function validationError(field, message, index) {
  const error = { field, message };

  if (Number.isInteger(index)) {
    error.index = index;
  }

  return error;
}

function validateOrderPayload({ userId, items }) {
  const details = [];

  if (!userId) {
    details.push(validationError("userId", "userId is required"));
  }

  if (!Array.isArray(items)) {
    details.push(validationError("items", "items must be an array"));
    return { details, normalizedItems: [] };
  }

  if (items.length === 0) {
    details.push(validationError("items", "items must include at least one item"));
  }

  const normalizedItems = items.map((item, index) => {
    if (!item || typeof item !== "object") {
      details.push(validationError("items", "item must be an object", index));
      return null;
    }

    const { productId, quantity } = item;
    let product;

    if (typeof productId !== "string" || productId.trim() === "") {
      details.push(validationError("productId", "productId is required", index));
    } else {
      product = getProduct(productId);

      if (!product) {
        details.push(validationError("productId", "productId must reference a known product", index));
      }
    }

    if (!Number.isInteger(quantity)) {
      details.push(validationError("quantity", "quantity must be an integer", index));
    } else if (quantity < 1) {
      details.push(validationError("quantity", "quantity must be at least 1", index));
    } else if (quantity > MAX_ITEM_QUANTITY) {
      details.push(validationError("quantity", `quantity must be no more than ${MAX_ITEM_QUANTITY}`, index));
    }

    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
      return null;
    }

    return {
      productId: product.id,
      quantity,
      unitPrice: product.unitPrice,
    };
  });

  return {
    details,
    normalizedItems: normalizedItems.filter(Boolean),
  };
}

function calculateTotalAmount(items) {
  const totalCents = items.reduce((sum, item) => {
    return sum + Math.round(item.unitPrice * 100) * item.quantity;
  }, 0);

  return totalCents / 100;
}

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
  const { userId, items } = req.body || {};
  const { details, normalizedItems } = validateOrderPayload({ userId, items });

  if (details.length > 0) {
    return res.status(400).json({
      error: "Invalid order payload",
      details,
    });
  }

  const order = {
    id: `ord_${Date.now()}`,
    userId,
    status: "pending",
    totalAmount: calculateTotalAmount(normalizedItems),
    items: normalizedItems,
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

module.exports = router;
module.exports.MAX_ITEM_QUANTITY = MAX_ITEM_QUANTITY;
