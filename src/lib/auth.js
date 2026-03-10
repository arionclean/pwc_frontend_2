export const STORAGE_KEY = "pwc_auth_token";
export const STORAGE_EXPIRY = "pwc_auth_expires";
export const STORAGE_USER = "pwc_auth_user";

function readSessionFrom(storage) {
  if (!storage) return null;
  const token = storage.getItem(STORAGE_KEY);
  const expiresAt = Number(storage.getItem(STORAGE_EXPIRY));
  if (!token || !expiresAt || Number.isNaN(expiresAt)) return null;
  if (Date.now() > expiresAt) {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem(STORAGE_EXPIRY);
    storage.removeItem(STORAGE_USER);
    return null;
  }
  const userRaw = storage.getItem(STORAGE_USER);
  let user = null;
  if (userRaw) {
    try {
      user = JSON.parse(userRaw);
    } catch {
      user = null;
    }
  }
  return { token, expiresAt, user };
}

export function getStoredSession() {
  if (typeof window === "undefined") return null;
  return readSessionFrom(window.localStorage) || readSessionFrom(window.sessionStorage);
}

export function getAuthToken() {
  return getStoredSession()?.token ?? null;
}

export function clearSession() {
  if (typeof window === "undefined") return;
  [window.localStorage, window.sessionStorage].forEach((storage) => {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem(STORAGE_EXPIRY);
    storage.removeItem(STORAGE_USER);
  });
}

export function setSession({ token, expiresAt, user }, rememberMe) {
  if (typeof window === "undefined") return;
  const primary = rememberMe ? window.localStorage : window.sessionStorage;
  const secondary = rememberMe ? window.sessionStorage : window.localStorage;
  secondary.removeItem(STORAGE_KEY);
  secondary.removeItem(STORAGE_EXPIRY);
  secondary.removeItem(STORAGE_USER);
  primary.setItem(STORAGE_KEY, token);
  primary.setItem(STORAGE_EXPIRY, String(expiresAt));
  if (user) {
    primary.setItem(STORAGE_USER, JSON.stringify(user));
  } else {
    primary.removeItem(STORAGE_USER);
  }
}

