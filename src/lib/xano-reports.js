const DEFAULT_REPORTS_BASE_URL = "https://xmhi-aj9d-cnsb.n7.xano.io/api:e4wlPQ3V";

export const REPORTS_BASE_URL =
  process.env.NEXT_PUBLIC_XANO_REPORTS_API_BASE || DEFAULT_REPORTS_BASE_URL;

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

export async function fetchDashboardTotalsV3({ token, date }) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  const query = params.toString() ? `?${params.toString()}` : "";

  const response = await fetch(
    `${REPORTS_BASE_URL}/analytics/report/totals_v3${query}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load dashboard stats.");
  }
  return body?.data || { global: {}, by_product: [] };
}

export async function fetchMonthlyChangeV4({ token, date, productIds = [] }) {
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

  const response = await fetch(
    `${REPORTS_BASE_URL}/analytics/monthly/monthly_change_v4${query}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load monthly analytics.");
  }

  return {
    data: Array.isArray(body?.data) ? body.data : [],
    products: Array.isArray(body?.products) ? body.products : [],
  };
}

export async function fetchMonthlyComparisonV3({ token, date, productIds = [] }) {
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

  const response = await fetch(
    `${REPORTS_BASE_URL}/analytics/monthly/monthly_change_v3${query}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load monthly comparison.");
  }

  return {
    currentMonth: Array.isArray(body?.current_month) ? body.current_month : [],
    lastMonth: Array.isArray(body?.last_month) ? body.last_month : [],
  };
}

export async function fetchTopChannelV3({ token, date, productIds = [] }) {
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

  const response = await fetch(
    `${REPORTS_BASE_URL}/analytics/monthly/top_chanel_v3${query}`,
    {
      method: "GET",
      headers: token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : {},
    }
  );

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load top channels.");
  }

  return {
    topChannels: Array.isArray(body?.top_channels) ? body.top_channels : [],
  };
}

export async function fetchAlltimeV2({ token, productIds = [] }) {
  const response = await fetch(
    `${REPORTS_BASE_URL}/analytics/alltime_v2`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ product: Array.isArray(productIds) ? productIds : [] }),
    }
  );

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load all-time total.");
  }

  const total = Number(body?.total ?? body?.data?.total ?? 0);
  return {
    total: Number.isFinite(total) ? total : 0,
  };
}

export async function fetchFocusV3({ token, productIds = [] }) {
  const response = await fetch(`${REPORTS_BASE_URL}/analytics/focus_v3`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ product: Array.isArray(productIds) ? productIds : [] }),
  });

  const body = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(body) || "Unable to load focus analytics.");
  }

  return body && typeof body === "object" ? body : { list: [] };
}
