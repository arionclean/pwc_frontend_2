"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Hash,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  UserX,
  Users,
} from "lucide-react";
import { getStoredSession } from "@/lib/auth";
import { useDashboardTopbar } from "@/lib/dashboard-topbar-store";
import { filterProductsByAllowed } from "@/lib/product-access";
import { fetchDashboardTotalsV3, fetchMonthlyChangeV4 } from "@/lib/xano-reports";
import { subscribeToDashboardRealtime } from "@/lib/xano-realtime";
import styles from "./page.module.css";

function getTodayDateInputValue() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isLikelyXanoId(value) {
  if (value == null) return false;
  return /^\d{6,}x\d{6,}$/i.test(String(value).trim());
}

function normalizeProduct(product, index) {
  const id =
    product?.internal_id ?? product?.products_variation_id ?? product?.id ?? `product-${index + 1}`;
  const rawName = product?.product_name || product?.short_name || product?.product || "";
  const name = rawName && !isLikelyXanoId(rawName) ? rawName : `Product ${index + 1}`;
  return {
    id: String(id),
    name,
  };
}

function formatChartDateLabel(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return "0%";
  return `${value.toFixed(1)}%`;
}

export default function DashboardPage() {
  const router = useRouter();
  const session = useMemo(() => getStoredSession(), []);

  const [selectedDate, setSelectedDate] = useState(getTodayDateInputValue);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [allowedProducts, setAllowedProducts] = useState([]);
  const [quickSelectedProducts, setQuickSelectedProducts] = useState([]);
  const [quickFilterModalOpen, setQuickFilterModalOpen] = useState(false);
  const [monthlyData, setMonthlyData] = useState([]);
  const [productsInitialized, setProductsInitialized] = useState(false);

  const realtimeRefreshRef = useRef({ lastRunAt: 0, timeoutId: null });
  const [stats, setStats] = useState({
    global: {
      total_bookings_today: 0,
      total_bookings_last_week: 0,
      checked_today: 0,
      checked_last_week: 0,
      percentage_difference: null,
    },
    by_product: [],
  });

  useEffect(() => {
    if (!session?.token) {
      router.replace("/");
    }
  }, [router, session]);

  useEffect(() => {
    return () => {
      const timeoutId = realtimeRefreshRef.current.timeoutId;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  const loadStats = useCallback(async () => {
    if (!session?.token) return;
    setLoading(true);
    setError("");
    try {
      const data = await fetchDashboardTotalsV3({
        token: session.token,
        date: selectedDate,
      });
      setStats({
        global: {
          total_bookings_today: Number(data?.global?.total_bookings_today) || 0,
          total_bookings_last_week: Number(data?.global?.total_bookings_last_week) || 0,
          checked_today: Number(data?.global?.checked_today) || 0,
          checked_last_week: Number(data?.global?.checked_last_week) || 0,
          percentage_difference:
            data?.global?.percentage_difference == null
              ? null
              : Number(data.global.percentage_difference),
        },
        by_product: Array.isArray(data?.by_product) ? data.by_product : [],
      });
    } catch (err) {
      setError(err?.message || "Failed to load dashboard stats.");
    } finally {
      setLoading(false);
    }
  }, [selectedDate, session?.token]);

  const loadQuickAnalytics = useCallback(
    async (overrideProductIds) => {
      if (!session?.token) return;

      const queryProductIds =
        overrideProductIds !== undefined
          ? overrideProductIds
          : productsInitialized
            ? quickSelectedProducts
            : undefined;

      if (productsInitialized && Array.isArray(queryProductIds) && queryProductIds.length === 0) {
        setMonthlyData([]);
        setAnalyticsError("");
        setAnalyticsLoading(false);
        return;
      }

      setAnalyticsLoading(true);
      setAnalyticsError("");
      try {
        const response = await fetchMonthlyChangeV4({
          token: session.token,
          date: selectedDate,
          productIds: queryProductIds,
        });

        const normalizedProducts = filterProductsByAllowed(response.products, session?.user)
          .map((product, index) => normalizeProduct(product, index))
          .filter((product) => product.id);

        setAllowedProducts(normalizedProducts);

        if (!productsInitialized) {
          setQuickSelectedProducts(normalizedProducts.map((product) => product.id));
          setProductsInitialized(true);
        } else {
          const allowedIds = new Set(normalizedProducts.map((product) => product.id));
          setQuickSelectedProducts((current) => {
            const filtered = current.filter((id) => allowedIds.has(id));
            if (filtered.length === current.length) return current;
            return filtered;
          });
        }

        setMonthlyData(Array.isArray(response.data) ? response.data : []);
      } catch (err) {
        setMonthlyData([]);
        setAnalyticsError(err?.message || "Failed to load quick analytics.");
      } finally {
        setAnalyticsLoading(false);
      }
    },
    [productsInitialized, quickSelectedProducts, selectedDate, session?.token, session?.user]
  );

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (!session?.token) return;
    loadQuickAnalytics(productsInitialized ? quickSelectedProducts : undefined);
  }, [loadQuickAnalytics, productsInitialized, quickSelectedProducts, selectedDate, session?.token]);

  const refreshDashboardData = useCallback(() => {
    loadStats();
    loadQuickAnalytics(productsInitialized ? quickSelectedProducts : undefined);
  }, [loadQuickAnalytics, loadStats, productsInitialized, quickSelectedProducts]);

  useEffect(() => {
    if (!session?.token) return undefined;

    const unsubscribe = subscribeToDashboardRealtime({
      token: session.token,
      onUpdate: () => {
        const now = Date.now();
        const elapsed = now - realtimeRefreshRef.current.lastRunAt;
        const minIntervalMs = 1400;

        if (elapsed >= minIntervalMs) {
          realtimeRefreshRef.current.lastRunAt = now;
          refreshDashboardData();
          return;
        }

        if (realtimeRefreshRef.current.timeoutId) {
          window.clearTimeout(realtimeRefreshRef.current.timeoutId);
        }

        realtimeRefreshRef.current.timeoutId = window.setTimeout(() => {
          realtimeRefreshRef.current.lastRunAt = Date.now();
          realtimeRefreshRef.current.timeoutId = null;
          refreshDashboardData();
        }, minIntervalMs - elapsed);
      },
      onError: (errorAction) => {
        console.warn("Xano realtime update error:", errorAction);
      },
    });

    return () => {
      if (realtimeRefreshRef.current.timeoutId) {
        window.clearTimeout(realtimeRefreshRef.current.timeoutId);
        realtimeRefreshRef.current.timeoutId = null;
      }
      unsubscribe();
    };
  }, [refreshDashboardData, session?.token]);

  if (!session?.token) return null;

  function handleRefresh() {
    refreshDashboardData();
  }

  const diff = stats.global.percentage_difference;
  const isNegativeDiff = diff != null && diff < 0;
  const isPositiveDiff = diff != null && diff > 0;

  const products = [...stats.by_product].sort(
    (a, b) => (Number(b?.total_bookings) || 0) - (Number(a?.total_bookings) || 0)
  );

  const totalToday = Number(stats.global.total_bookings_today) || 0;
  const totalLastWeek = Number(stats.global.total_bookings_last_week) || 0;
  const checkedToday = Number(stats.global.checked_today) || 0;
  const checkInRateToday = totalToday > 0 ? (checkedToday / totalToday) * 100 : 0;
  const stillNeededToMatchLastWeek = Math.max(totalLastWeek - totalToday, 0);
  const productTotalToday = products.reduce((sum, item) => sum + (Number(item?.total_bookings) || 0), 0);
  const topProduct = products[0] || null;
  const topProductTotal = Number(topProduct?.total_bookings) || 0;
  const topProductShare = productTotalToday > 0 ? (topProductTotal / productTotalToday) * 100 : 0;
  const enrichedProducts = products.map((item, index) => {
    const total = Number(item?.total_bookings) || 0;
    const share = productTotalToday > 0 ? (total / productTotalToday) * 100 : 0;
    return {
      ...item,
      rank: index + 1,
      total,
      share,
    };
  });

  const quickStats = useMemo(() => {
    if (monthlyData.length === 0) {
      return {
        totalCustomers: 0,
        highestDay: 0,
        dailyAverage: 0,
        totalNotChecked: 0,
        lowestDay: 0,
      };
    }

    const totals = monthlyData.map((item) => Number(item?.total_pax) || 0);
    const checked = monthlyData.map((item) => Number(item?.checked_in_pax) || 0);
    const totalCustomers = totals.reduce((sum, value) => sum + value, 0);
    const totalChecked = checked.reduce((sum, value) => sum + value, 0);

    return {
      totalCustomers,
      highestDay: Math.max(...totals),
      dailyAverage: Math.round(totalCustomers / totals.length),
      totalNotChecked: Math.max(totalCustomers - totalChecked, 0),
      lowestDay: Math.min(...totals),
    };
  }, [monthlyData]);

  const maxBarValue = useMemo(() => {
    const maxValue = Math.max(...monthlyData.map((item) => Number(item?.total_pax) || 0), 0);
    return maxValue > 0 ? maxValue : 1;
  }, [monthlyData]);

  const hasQuickSelectedProducts = quickSelectedProducts.length > 0;
  const quickSelectedProductsSet = useMemo(
    () => new Set(quickSelectedProducts),
    [quickSelectedProducts]
  );
  const allQuickProductsSelected =
    allowedProducts.length > 0 && quickSelectedProducts.length === allowedProducts.length;
  const quickSelectedCount = quickSelectedProducts.length;

  function handleToggleQuickProduct(productId) {
    setQuickSelectedProducts((current) => {
      const next = new Set(current);
      if (next.has(productId)) {
        if (next.size === 1) return current;
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return Array.from(next);
    });
  }

  function handleSelectAllQuickProducts() {
    setQuickSelectedProducts(allowedProducts.map((product) => product.id));
  }

  const topbarInlineControls = useMemo(
    () => (
      <div className={styles.topbarInlineControls}>
        <label className={styles.topbarDateControl}>
          <CalendarDays size={14} />
          <input
            type="date"
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
            aria-label="Filter dashboard by date"
          />
        </label>

        <button
          type="button"
          className={styles.topbarRefreshButton}
          onClick={handleRefresh}
          disabled={loading || analyticsLoading}
        >
          {loading || analyticsLoading ? "Loading..." : "Refresh"}
        </button>

        <button
          type="button"
          className={styles.filterOpenButton}
          onClick={() => setQuickFilterModalOpen(true)}
        >
          <SlidersHorizontal size={14} />
          <span>Filter by Product</span>
        </button>
        {!allQuickProductsSelected ? (
          <span className={styles.inlineSummary}>{`${quickSelectedCount} selected`}</span>
        ) : null}
      </div>
    ),
    [allQuickProductsSelected, analyticsLoading, loading, quickSelectedCount, selectedDate]
  );

  useDashboardTopbar(
    useMemo(
      () => ({
        inlineControls: topbarInlineControls,
        inlineControlsLabel: "Dashboard quick filters",
      }),
      [topbarInlineControls]
    )
  );

  return (
    <>
      {error ? <p className={styles.error}>{error}</p> : null}

      <section className={styles.statsGrid}>
        <article className={styles.statCard}>
          <div className={styles.statHeadingRow}>
            <h2>Total customers</h2>
            <span className={styles.statIconBadge}>
              <Users size={15} />
            </span>
          </div>
          <strong>{totalToday.toLocaleString()}</strong>
          {isNegativeDiff ? (
            <div className={styles.benchmarkWrap}>
              <p
                className={styles.benchmarkNote}
                data-tooltip={`LAST-WEEK BENCHMARK\n${totalLastWeek.toLocaleString()}`}
                title={`LAST-WEEK BENCHMARK\n${totalLastWeek.toLocaleString()}`}
              >
                {stillNeededToMatchLastWeek.toLocaleString()} needed to match last week
              </p>
            </div>
          ) : isPositiveDiff ? (
            <p className={styles.positive}>{Math.abs(diff).toFixed(2)}% vs last week</p>
          ) : diff === 0 ? (
            <p className={styles.neutral}>No change vs last week</p>
          ) : (
            <p className={styles.neutral}>No last-week comparison yet</p>
          )}
        </article>

        <article className={styles.statCard}>
          <div className={styles.statHeadingRow}>
            <h2>Checked-in customers</h2>
            <span className={styles.statIconBadge}>
              <CheckCircle2 size={15} />
            </span>
          </div>
          <strong>{checkedToday.toLocaleString()}</strong>
          <p className={styles.neutral}>Check-in rate {formatPercent(checkInRateToday)}</p>
          <div className={styles.rateBar}>
            <span style={{ width: `${Math.min(checkInRateToday, 100)}%` }} />
          </div>
        </article>
      </section>

      <section className={styles.insightStrip} aria-label="Insight summary">
        <article className={styles.insightItem}>
          <span className={styles.insightLabel}>Top product contribution</span>
          <strong>{formatPercent(topProductShare)}</strong>
          <p>{topProduct?.product_name || topProduct?.product || "No product data"}</p>
        </article>
      </section>

      <section className={styles.productsGrid}>
        {enrichedProducts.map((item) => (
          <article key={`${item.product}-${item.products_variation_id ?? ""}`} className={styles.productCard}>
            <div className={styles.productHeader}>
              <h3>{item.product_name || item.product || "Unknown product"}</h3>
              <span className={styles.productRank}>#{item.rank}</span>
            </div>
            <strong>{item.total.toLocaleString()}</strong>
            <div className={styles.productBar}>
              <span style={{ width: `${Math.min(item.share, 100)}%` }} />
            </div>
            <p>{formatPercent(item.share)} of today's total</p>
          </article>
        ))}

        {!loading && products.length === 0 ? (
          <article className={styles.emptyCard}>
            <p>No stats for the selected date and allowed products.</p>
          </article>
        ) : null}
      </section>

      <section className={styles.quickAnalyticsSection}>
        <div className={styles.quickAnalyticsHeader}>
          <div>
            <span className={styles.quickAnalyticsTitle}>Quick analytics</span>
            <p className={styles.quickAnalyticsSubtitle}>Users checked per month</p>
          </div>
        </div>

        {analyticsError ? <p className={styles.error}>{analyticsError}</p> : null}

        <div className={styles.quickAnalyticsContent}>
          <div className={styles.chartContainer}>
            {analyticsLoading ? <div className={styles.chartState}>Loading data...</div> : null}

            {!analyticsLoading && productsInitialized && !hasQuickSelectedProducts ? (
              <div className={styles.chartState}>Select at least one product to view data.</div>
            ) : null}

            {!analyticsLoading && !analyticsError && hasQuickSelectedProducts && monthlyData.length === 0 ? (
              <div className={styles.chartState}>No monthly data for the selected filters.</div>
            ) : null}

            {!analyticsLoading && !analyticsError && hasQuickSelectedProducts && monthlyData.length > 0 ? (
              <div className={styles.chartViewport}>
                <div className={styles.chartBars}>
                  {monthlyData.map((item, index) => {
                    const total = Number(item?.total_pax) || 0;
                    const checkedIn = Number(item?.checked_in_pax) || 0;
                    const barHeight = `${Math.max((total / maxBarValue) * 100, 2)}%`;
                    return (
                      <article
                        key={`${item?.date ?? "day"}-${index}`}
                        className={styles.chartColumn}
                        title={`Total Pax: ${total} | Checked In: ${checkedIn}`}
                      >
                        <span className={styles.chartValue}>{total.toLocaleString()}</span>
                        <div className={styles.chartTrack}>
                          <span className={styles.chartBar} style={{ height: barHeight }} />
                        </div>
                        <span className={styles.chartLabel}>{formatChartDateLabel(item?.date)}</span>
                      </article>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <aside className={styles.quickStatsSidebar}>
            <span className={styles.quickStatsTitle}>Quick stats</span>

            <article className={styles.quickStatCard}>
              <div className={styles.quickStatLabel}>
                <Users size={18} />
                <span>Total customers</span>
              </div>
              <strong>{quickStats.totalCustomers.toLocaleString()}</strong>
            </article>

            <article className={styles.quickStatCard}>
              <div className={styles.quickStatLabel}>
                <TrendingUp size={18} />
                <span>Highest day</span>
              </div>
              <strong>{quickStats.highestDay.toLocaleString()}</strong>
            </article>

            <article className={styles.quickStatCard}>
              <div className={styles.quickStatLabel}>
                <Hash size={18} />
                <span>Daily average</span>
              </div>
              <strong>{quickStats.dailyAverage.toLocaleString()}</strong>
            </article>

            <article className={styles.quickStatCard}>
              <div className={styles.quickStatLabel}>
                <UserX size={18} />
                <span>Total not checked</span>
              </div>
              <strong>{quickStats.totalNotChecked.toLocaleString()}</strong>
            </article>

            <article className={styles.quickStatCard}>
              <div className={styles.quickStatLabel}>
                <TrendingDown size={18} />
                <span>Lowest day</span>
              </div>
              <strong>{quickStats.lowestDay.toLocaleString()}</strong>
            </article>
          </aside>
        </div>
      </section>

      {typeof document !== "undefined" && quickFilterModalOpen
        ? createPortal(
            <div
              className={styles.filterOverlay}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setQuickFilterModalOpen(false);
                }
              }}
            >
              <section className={styles.filterModal} role="dialog" aria-modal="true" aria-label="Filter by product">
                <h3 className={styles.filterModalTitle}>Filter by Product</h3>

                <div className={styles.filterOptionList}>
                  <button
                    type="button"
                    className={allQuickProductsSelected ? styles.filterOptionSelected : styles.filterOption}
                    onClick={handleSelectAllQuickProducts}
                  >
                    <span>All Products</span>
                    {allQuickProductsSelected ? (
                      <Check size={22} className={styles.filterOptionCheck} />
                    ) : null}
                  </button>

                  {allowedProducts.map((product) => {
                    const isSelected = quickSelectedProductsSet.has(product.id);
                    return (
                      <button
                        key={`dashboard-modal-${product.id}`}
                        type="button"
                        className={isSelected ? styles.filterOptionSelected : styles.filterOption}
                        onClick={() => handleToggleQuickProduct(product.id)}
                      >
                        <span>{product.name}</span>
                        {isSelected ? <Check size={22} className={styles.filterOptionCheck} /> : null}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className={styles.filterDoneButton}
                  onClick={() => setQuickFilterModalOpen(false)}
                >
                  Done
                </button>
              </section>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
