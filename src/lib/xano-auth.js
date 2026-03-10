const DEFAULT_LOGIN_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:qxOjICoi/auth/login";
const API_ID = 1343;

export const LOGIN_URL = process.env.NEXT_PUBLIC_XANO_AUTH_LOGIN_URL || DEFAULT_LOGIN_URL;

function getMessageFromBody(body) {
  if (!body || typeof body !== "object") return "";
  return (
    body.message ||
    body.error ||
    body.msg ||
    body.details ||
    ""
  );
}

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function parseExpiry(rawExpiry) {
  if (!rawExpiry) return Date.now() + 7 * 24 * 60 * 60 * 1000;
  const asNumber = Number(rawExpiry);
  if (!Number.isNaN(asNumber) && asNumber > 0) {
    if (asNumber > 1_000_000_000_000) return asNumber;
    return asNumber * 1000;
  }
  const asDate = Date.parse(rawExpiry);
  if (!Number.isNaN(asDate)) return asDate;
  return Date.now() + 7 * 24 * 60 * 60 * 1000;
}

export async function loginWithXano({ email, password }) {
  const response = await fetch(LOGIN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  const body = await parseJsonSafe(response);

  if (!response.ok) {
    throw new Error(getMessageFromBody(body) || "Invalid Credentials.");
  }

  return body;
}

export function normalizeLoginPayload(payload) {
  const token = payload?.authToken || null;
  if (!token) {
    throw new Error(`API #${API_ID} returned no auth token.`);
  }
  return {
    token,
    user: payload?.user || null,
    expiresAt: parseExpiry(payload?.token_expiration),
  };
}
