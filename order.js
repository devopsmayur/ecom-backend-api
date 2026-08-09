const express = require("express");
const router = express.Router();

// ---------------------------------------------------------------------------
// Domain constants
// ---------------------------------------------------------------------------

const ORDER_STATUSES = [
  "pending",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "on_hold",     // new – CS team can freeze fulfillment
  "refunded",    // new – post-delivery refund
];

// Legal state transitions — PATCH rejects anything not listed here
const STATUS_TRANSITIONS = {
  pending:    ["processing", "cancelled", "on_hold"],
  processing: ["shipped", "cancelled", "on_hold"],
  on_hold:    ["processing", "cancelled"],
  shipped:    ["delivered", "cancelled"],
  delivered:  ["refunded"],
  cancelled:  [],
  refunded:   [],
};

const TAX_RATE = 0.08;           // 8 % flat tax
const DEFAULT_CURRENCY = "USD";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Converts a dollar amount to integer cents.
 * @param {number} dollars - The amount in dollars.
 * @return {number} The rounded amount in cents.
 */
function toCents(dollars) {
  return Math.round(dollars * 100);
}

/**
 * Calculates subtotal, tax, total, and currency for order line items.
 * @param {Array<Object>} lineItems - Line items containing integer-cent totals.
 * @return {{subtotal: number, tax: number, total: number, currency: string}} The pricing breakdown in integer cents.
 */
function buildPricing(lineItems) {
  const subtotal = lineItems.reduce((s, li) => s + li.lineTotal, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  return {
    subtotal,               // integer cents
    tax,                    // integer cents
    total: subtotal + tax,  // integer cents
    currency: DEFAULT_CURRENCY,
  };
}

/**
 * Normalizes raw order data into a line item with product details, quantity, and cent-based totals.
 * @param {Object} raw - Raw line-item data containing product and pricing fields.
 * @return {Object} The normalized line item.
 */
function toLineItem(raw) {
  return {
    product: {
      id: raw.productId ?? raw.product?.id,
      name: raw.productName ?? raw.product?.name ?? null,
      price: toCents(raw.unitPrice ?? raw.product?.price ?? 0), // cents
    },
    quantity: raw.quantity,
    lineTotal: toCents((raw.unitPrice ?? raw.product?.price ?? 0) * raw.quantity),
  };
}

/**
 * Builds Unix epoch timestamps for an order's creation and optional update times.
 * @param {Date} createdDate - The order creation date.
 * @param {Date} updatedDate - The optional order update date.
 * @return {{created: number, updated: number|null}} The creation timestamp and update timestamp, or `null` when no update date is provided.
 */
function buildTimestamps(createdDate, updatedDate) {
  return {
    created: Math.floor(createdDate.getTime() / 1000), // Unix epoch seconds
    updated: updatedDate
      ? Math.floor(updatedDate.getTime() / 1000)
      : null,
  };
}

/**
 * Builds a standardized error response payload.
 * @param {string} code - The error code.
 * @param {string} message - The error message.
 * @param {Array} [details=[]] - Additional error details.
 * @return {{error: {code: string, message: string, details?: Array}}} The structured error response.
 */
function errorResponse(code, message, details = []) {
  return {
    error: {
      code,
      message,
      ...(details.length && { details }),
    },
  };
}

// ---------------------------------------------------------------------------
// GET /api/v1/orders
// ---------------------------------------------------------------------------
router.get("/", (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);

  const now = new Date();
  const sampleItems = [
    toLineItem({ productId: "prod_01", quantity: 2, unitPrice: 29.99 }),
  ];

  const orders = [
    {
      id: "ord_001",
      customer: {                        // was flat `userId`
        id: "usr_123",
        segment: "retail",
      },
      status: "pending",
      pricing: buildPricing(sampleItems), // was flat `totalAmount`
      lineItems: sampleItems,             // was `items`
      timestamps: buildTimestamps(now),   // was `createdAt` ISO string
      metadata: {},
    },
  ];

  // Paginated envelope — previously a bare `{ data: [...] }`
  res.json({
    data: {
      orders,
      pagination: {
        page,
        limit,
        totalItems: orders.length,
        totalPages: 1,
      },
    },
  });
});

// ---------------------------------------------------------------------------
// POST /api/v1/orders
// ---------------------------------------------------------------------------
router.post("/", (req, res) => {
  const { customer, lineItems } = req.body;   // was `userId` + `items`

  const problems = [];
  if (!customer?.id) {
    problems.push({ field: "customer.id", reason: "required" });
  }
  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    problems.push({ field: "lineItems", reason: "must be a non-empty array" });
  }
  if (lineItems) {
    lineItems.forEach((li, idx) => {
      if (!li.product?.id) {
        problems.push({
          field: `lineItems[${idx}].product.id`,
          reason: "required",
        });
      }
      if (typeof li.product?.price !== "number") {
        problems.push({
          field: `lineItems[${idx}].product.price`,
          reason: "must be a number (dollar amount)",
        });
      }
    });
  }
  if (problems.length) {
    return res
      .status(422)                               // was 400
      .json(errorResponse("VALIDATION_ERROR", "Invalid order payload", problems));
  }

  const builtItems = lineItems.map(toLineItem);
  const now = new Date();

  const order = {
    id: `ord_${Date.now()}`,
    customer: {                                   // was flat `userId`
      id: customer.id,
      segment: customer.segment ?? "unknown",
    },
    status: "pending",
    pricing: buildPricing(builtItems),            // was flat `totalAmount`
    lineItems: builtItems,                        // was `items`
    timestamps: buildTimestamps(now),             // was `createdAt`
    metadata: {},
  };

  res.status(201).json({ data: { order } });      // was `{ data: order }`
});

// ---------------------------------------------------------------------------
// PATCH /api/v1/orders/:id/status
// ---------------------------------------------------------------------------
router.patch("/:id/status", (req, res) => {
  const { status, reason } = req.body;

  // --- validate status value ---
  if (!ORDER_STATUSES.includes(status)) {
    return res.status(400).json(
      errorResponse(
        "INVALID_STATUS",
        `status must be one of: ${ORDER_STATUSES.join(", ")}`,
      ),
    );
  }

  // --- validate state-machine transition ---
  // In a real app currentStatus would come from DB; here we default to "pending"
  const currentStatus = req.query.currentStatus ?? "pending";
  const allowed = STATUS_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(status)) {
    return res.status(409).json(                  // was 400
      errorResponse(
        "ILLEGAL_TRANSITION",
        `Cannot move from "${currentStatus}" to "${status}"`,
        [{ from: currentStatus, to: status, allowed }],
      ),
    );
  }

  // --- cancellation / refund require a reason ---
  if (["cancelled", "refunded"].includes(status) && !reason) {
    return res.status(422).json(
      errorResponse(
        "REASON_REQUIRED",
        `A reason is required when setting status to "${status}"`,
      ),
    );
  }

  const now = new Date();
  res.json({
    data: {
      id: req.params.id,
      status,
      previousStatus: currentStatus,
      reason: reason ?? null,
      timestamps: buildTimestamps(new Date(), now),  // was flat `updatedAt`
    },
  });
});

module.exports = router;
