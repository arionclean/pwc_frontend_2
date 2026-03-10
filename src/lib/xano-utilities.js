const DEFAULT_UTILITIES_BASE_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:uGgIluYI";

export const UTILITIES_BASE_URL =
  process.env.NEXT_PUBLIC_XANO_UTILITIES_API_BASE || DEFAULT_UTILITIES_BASE_URL;

function getErrorMessage(body) {
  if (!body || typeof body !== "object") return "";
  return body.message || body.error || body.msg || "";
}

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function normalizeSearchItems(body) {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.items)) return body.items;
  if (Array.isArray(body?.data)) return body.data;
  return [];
}

export async function searchBookings({ query, token }) {
  const params = new URLSearchParams();
  if (query) params.set("query", query.trim());
  const queryString = params.toString() ? `?${params.toString()}` : "";

  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${UTILITIES_BASE_URL}/search${queryString}`, {
    method: "GET",
    headers,
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to search bookings.");
  }

  const items = normalizeSearchItems(body);
  return {
    items,
    total: Number(body?.total) || items.length,
  };
}
