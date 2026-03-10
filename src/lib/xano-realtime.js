import { XanoClient } from "@xano/js-sdk";
import { REPORTS_BASE_URL } from "@/lib/xano-reports";

export const XANO_REALTIME_CANONICAL =
  process.env.NEXT_PUBLIC_XANO_REALTIME_CANONICAL || "";

export const XANO_REALTIME_CHANNEL =
  process.env.NEXT_PUBLIC_XANO_REALTIME_CHANNEL || "bookings_list/2";

export const XANO_REALTIME_SIGNAL =
  process.env.NEXT_PUBLIC_XANO_REALTIME_SIGNAL || "";

function getInstanceBaseUrl() {
  const explicit = process.env.NEXT_PUBLIC_XANO_INSTANCE_BASE_URL;
  if (explicit && String(explicit).trim()) {
    const trimmed = String(explicit).trim();
    return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  }

  try {
    const origin = new URL(REPORTS_BASE_URL).origin;
    return `${origin}/`;
  } catch {
    return null;
  }
}

function actionMatchesSignal(action, signalName) {
  const signal = (signalName || "").trim().toLowerCase();
  if (!signal) return true;

  const payload = action?.payload;
  const candidates = [
    action?.action,
    payload?.event,
    payload?.type,
    payload?.name,
    payload?.signal,
    payload?.trigger,
    payload?.topic,
  ]
    .filter((value) => typeof value === "string")
    .map((value) => value.toLowerCase());

  if (candidates.some((value) => value.includes(signal))) {
    return true;
  }

  if (typeof payload === "string" && payload.toLowerCase().includes(signal)) {
    return true;
  }

  if (payload && typeof payload === "object") {
    try {
      const serialized = JSON.stringify(payload).toLowerCase();
      return serialized.includes(signal);
    } catch {
      return false;
    }
  }

  return false;
}

function isBookingUpdateAction(action) {
  const actionName = typeof action?.action === "string" ? action.action.toLowerCase() : "";
  return actionName === "event" || actionName === "message";
}

export function subscribeToDashboardRealtime({ token, onUpdate, onError }) {
  const instanceBaseUrl = getInstanceBaseUrl();
  const channelName = XANO_REALTIME_CHANNEL;
  const connectionCanonical = XANO_REALTIME_CANONICAL;

  if (!token || !instanceBaseUrl || !channelName || !connectionCanonical) {
    return () => {};
  }

  const xano = new XanoClient({
    instanceBaseUrl,
    authToken: token,
    realtimeAuthToken: token,
    realtimeConnectionCanonical: connectionCanonical,
  });

  const channel = xano.channel(channelName);

  channel.on(
    (action) => {
      if (isBookingUpdateAction(action) && actionMatchesSignal(action, XANO_REALTIME_SIGNAL)) {
        onUpdate?.(action);
      }
    },
    (errorAction) => {
      onError?.(errorAction);
    }
  );

  return () => {
    try {
      channel.destroy();
    } catch {
      // no-op cleanup
    }
  };
}
