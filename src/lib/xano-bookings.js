const DEFAULT_BOOKINGS_LEGACY_FIX_BASE_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:2k2IsvEZ";
const DEFAULT_BOOKINGS_LIST_BASE_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:2k2IsvEZ";
const DEFAULT_PRODUCTS_BASE_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:bzzXiLA1";
const DEFAULT_DROPDOWN_TIMES_BASE_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:QJXbZ3-s";

export const BOOKINGS_LEGACY_FIX_BASE_URL =
  process.env.NEXT_PUBLIC_XANO_BOOKINGS_LEGACY_FIX_API_BASE || DEFAULT_BOOKINGS_LEGACY_FIX_BASE_URL;

export const BOOKINGS_LIST_BASE_URL =
  process.env.NEXT_PUBLIC_XANO_BOOKINGS_LIST_API_BASE || DEFAULT_BOOKINGS_LIST_BASE_URL;

export const PRODUCTS_BASE_URL =
  process.env.NEXT_PUBLIC_XANO_PRODUCTS_API_BASE || DEFAULT_PRODUCTS_BASE_URL;

export const DROPDOWN_TIMES_BASE_URL =
  process.env.NEXT_PUBLIC_XANO_DROPDOWN_TIMES_API_BASE || DEFAULT_DROPDOWN_TIMES_BASE_URL;

function getErrorMessage(body) {
  if (!body || typeof body !== "object") return "";
  return body.message || body.error || body.msg || body.details || "";
}

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function normalizeProducts(body) {
  if (Array.isArray(body?.products)) return body.products;
  if (Array.isArray(body?.products?.products)) return body.products.products;
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body)) return body;
  return [];
}

function normalizeSlots(body) {
  const raw = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
  return raw
    .map((item) => {
      if (typeof item === "string") {
        return { slot: item, available: true };
      }
      const slot = item?.slot == null ? "" : String(item.slot).trim();
      return {
        slot,
        available: item?.available !== false,
      };
    })
    .filter((item) => item.slot);
}

function normalizeBookingsGroups(body) {
  const groups = Array.isArray(body?.bookings)
    ? body.bookings
    : Array.isArray(body?.data)
      ? body.data
      : Array.isArray(body)
        ? body
        : [];

  return groups
    .map((group) => ({
      display_date: group?.display_date ? String(group.display_date) : "",
      date: Number(group?.date) || null,
      bookings: Array.isArray(group?.bookings) ? group.bookings : [],
    }))
    .filter((group) => group.display_date || group.bookings.length > 0);
}

function buildAuthHeaders(token, includeJson) {
  const headers = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchScheduleProducts({ token } = {}) {
  const response = await fetch(`${PRODUCTS_BASE_URL}/products`, {
    method: "GET",
    headers: buildAuthHeaders(token, false),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load products.");
  }

  return normalizeProducts(body);
}

export async function fetchAvailableSlots({ token, productVariationId, date }) {
  if (!productVariationId) return [];

  const params = new URLSearchParams();
  params.set("product_variation_id", String(productVariationId));
  if (date) params.set("date", date);

  const response = await fetch(`${DROPDOWN_TIMES_BASE_URL}/manage_slots_0?${params.toString()}`, {
    method: "GET",
    headers: buildAuthHeaders(token, false),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load available slots.");
  }

  return normalizeSlots(body);
}

export async function createLegacyBooking({ token, payload }) {
  const response = await fetch(`${BOOKINGS_LEGACY_FIX_BASE_URL}/booking`, {
    method: "POST",
    headers: buildAuthHeaders(token, true),
    body: JSON.stringify(payload),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to create booking.");
  }

  return body || {};
}

export async function fetchBookingsQueryAllV3({ token, date } = {}) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  const query = params.toString() ? `?${params.toString()}` : "";

  const response = await fetch(`${BOOKINGS_LIST_BASE_URL}/querry_all_v3${query}`, {
    method: "GET",
    headers: buildAuthHeaders(token, false),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load bookings list.");
  }

  return normalizeBookingsGroups(body);
}

export async function fetchBookingsQueryAllV4({ token, date, productIds = [] } = {}) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);

  if (Array.isArray(productIds)) {
    productIds.forEach((productId) => {
      if (productId != null && String(productId).trim() !== "") {
        params.append("product[]", String(productId));
      }
    });
  }

  const query = params.toString() ? `?${params.toString()}` : "";

  const response = await fetch(`${BOOKINGS_LIST_BASE_URL}/querry_all_v4${query}`, {
    method: "GET",
    headers: buildAuthHeaders(token, false),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load bookings list.");
  }

  return normalizeBookingsGroups(body);
}

export async function fetchBookingsQueryAllV5({ token, date, productIds = [] } = {}) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);

  if (Array.isArray(productIds)) {
    productIds.forEach((productId) => {
      if (productId != null && String(productId).trim() !== "") {
        params.append("product[]", String(productId));
      }
    });
  }

  const query = params.toString() ? `?${params.toString()}` : "";

  const response = await fetch(`${BOOKINGS_LIST_BASE_URL}/querry_all_v5${query}`, {
    method: "GET",
    headers: buildAuthHeaders(token, false),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load bookings list.");
  }

  return normalizeBookingsGroups(body);
}
