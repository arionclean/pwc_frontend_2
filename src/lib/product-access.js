function toIdString(value) {
  if (value == null) return "";
  const text = String(value).trim();
  return text;
}

export function getProductKeys(product) {
  const keys = [
    product?.internal_id,
    product?.products_variation_id,
    product?.product_variation_id,
    product?.id,
  ]
    .map(toIdString)
    .filter(Boolean);

  return Array.from(new Set(keys));
}

function parseAllowedProductsString(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      return normalizeAllowedProducts(JSON.parse(trimmed));
    } catch {
      return trimmed
        .split(",")
        .map((chunk) => chunk.trim())
        .filter(Boolean);
    }
  }

  return trimmed
    .split(",")
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}

export function normalizeAllowedProducts(rawAllowed) {
  if (rawAllowed == null) return [];

  if (Array.isArray(rawAllowed)) {
    return rawAllowed.flatMap((entry) => normalizeAllowedProducts(entry)).filter(Boolean);
  }

  if (typeof rawAllowed === "string") {
    return parseAllowedProductsString(rawAllowed);
  }

  if (typeof rawAllowed === "number") {
    return [String(rawAllowed)];
  }

  if (typeof rawAllowed === "object") {
    const keys = getProductKeys(rawAllowed);
    if (keys.length > 0) return keys;
    if (Array.isArray(rawAllowed?.ids)) {
      return normalizeAllowedProducts(rawAllowed.ids);
    }
  }

  return [];
}

export function getAllowedProductSet(user) {
  const rawAllowed =
    user?.allowed_products ??
    user?.allowedProducts ??
    user?.products_allowed ??
    user?.product_ids ??
    [];

  const ids = normalizeAllowedProducts(rawAllowed).map(toIdString).filter(Boolean);
  return new Set(ids);
}

export function filterProductsByAllowed(products, user) {
  const allowedSet = getAllowedProductSet(user);
  if (allowedSet.size === 0) return Array.isArray(products) ? products : [];

  return (Array.isArray(products) ? products : []).filter((product) =>
    getProductKeys(product).some((key) => allowedSet.has(key))
  );
}
