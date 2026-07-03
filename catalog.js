const PRODUCT_CATALOG = Object.freeze({
  prod_01: Object.freeze({ id: "prod_01", name: "Classic Tee", unitPrice: 29.99 }),
  prod_02: Object.freeze({ id: "prod_02", name: "Canvas Tote", unitPrice: 19.5 }),
  prod_03: Object.freeze({ id: "prod_03", name: "Travel Mug", unitPrice: 14.25 }),
});

function getProduct(productId) {
  return PRODUCT_CATALOG[productId];
}

module.exports = {
  PRODUCT_CATALOG,
  getProduct,
};
