"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Check, FileText, Sparkles, SlidersHorizontal } from "lucide-react";
import Chart from "chart.js/auto";
import { getStoredSession } from "@/lib/auth";
import { useDashboardTopbar } from "@/lib/dashboard-topbar-store";
import { fetchScheduleProducts } from "@/lib/xano-bookings";
import { filterProductsByAllowed } from "@/lib/product-access";
import { fetchFocusV3, fetchMonthlyComparisonV3, fetchTopChannelV3 } from "@/lib/xano-reports";
import styles from "./page.module.css";

const FALLBACK = {
  list: [
    {
      name: "Viator.com",
      total_paxs: 97,
      organic: false,
      list: [
        {
          bookings_product_var1: "Miami City Tours - 5 Sites, 4 Stops, One Tour - 3.5 Hours of Fun",
          paxs: 52,
        },
        {
          bookings_product_var1: "Miami City Tour and Boat Tour - Land & Sea Combo",
          paxs: 14,
        },
        {
          bookings_product_var1: "Miami 3 in 1 City Tour: South Beach, Wynwood & Little Havana",
          paxs: 8,
        },
      ],
    },
    {
      name: "kiosk-sale-card",
      total_paxs: 63,
      organic: true,
      list: [
        { bookings_product_var1: "Miami Skyline Cruises", paxs: 56 },
        { bookings_product_var1: "Miami 5 in 1 City Tour", paxs: 7 },
      ],
    },
    {
      name: "GetYourGuide",
      total_paxs: 50,
      organic: false,
      list: [
        {
          bookings_product_var1: "Miami Skyline City Bus Tour: Discover the City's Hidden Treasures",
          paxs: 20,
        },
        { bookings_product_var1: "Roundtrip Bus Tour from Miami to Key West", paxs: 19 },
        { bookings_product_var1: "Miami 5 in 1 City Tour", paxs: 6 },
      ],
    },
  ],
};

function isLikelyXanoId(value) {
  if (value == null) return false;
  return /^\d{6,}x\d{6,}$/i.test(String(value).trim());
}

function normalizeProduct(product, index) {
  const id = product?.internal_id ?? product?.products_variation_id ?? product?.id ?? `product-${index + 1}`;
  const rawName = product?.product_name || product?.short_name || product?.product || "";
  const name = rawName && !isLikelyXanoId(rawName) ? rawName : `Product ${index + 1}`;
  return {
    id: String(id),
    name,
  };
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(Number(value) || 0);
}

function computeTotals(list) {
  const total = list.reduce((sum, item) => sum + (Number(item?.total_paxs) || 0), 0);
  const organic = list.reduce(
    (sum, item) => sum + (item?.organic ? Number(item?.total_paxs) || 0 : 0),
    0
  );
  return {
    total,
    organic,
    ota: Math.max(total - organic, 0),
  };
}

const MONTH_OPTIONS = [
  { value: 1, label: "Jan" },
  { value: 2, label: "Feb" },
  { value: 3, label: "Mar" },
  { value: 4, label: "Apr" },
  { value: 5, label: "May" },
  { value: 6, label: "Jun" },
  { value: 7, label: "Jul" },
  { value: 8, label: "Aug" },
  { value: 9, label: "Sep" },
  { value: 10, label: "Oct" },
  { value: 11, label: "Nov" },
  { value: 12, label: "Dec" },
];

function formatDateForComparisonApi(month, day, year) {
  const shortYear = String(year).slice(-2);
  return `${month}/${day}/${shortYear}`;
}

function calculateChange(current, previous) {
  const currentValue = Number(current) || 0;
  const previousValue = Number(previous) || 0;
  if (previousValue === 0) return currentValue > 0 ? 100 : 0;
  return Math.round(((currentValue - previousValue) / previousValue) * 100);
}

function formatChange(value) {
  const numeric = Number(value) || 0;
  return `${numeric >= 0 ? "+" : ""}${numeric}%`;
}

const TAB_META = {
  channels: {
    label: "Channels",
    subtitle: "Live source and product contribution overview",
  },
  monthly: {
    label: "Monthly",
    subtitle: "Month-to-month comparison for selected products",
  },
  sales: {
    label: "Sales report",
    subtitle: "Top channels and passenger volume",
  },
};

export default function AnalyticsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useMemo(() => getStoredSession(), []);

  const [products, setProducts] = useState([]);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [focusData, setFocusData] = useState(FALLBACK);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filter, setFilter] = useState("all");
  const [productsReady, setProductsReady] = useState(false);
  const [pageError, setPageError] = useState("");
  const [debugText, setDebugText] = useState("");
  const [activeTab, setActiveTab] = useState("channels");
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [productFilterOpen, setProductFilterOpen] = useState(false);
  const [topbarQuery, setTopbarQuery] = useState("");
  const [monthlyComparison, setMonthlyComparison] = useState({ currentMonth: [], lastMonth: [] });
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [monthlyError, setMonthlyError] = useState("");
  const [salesMonth, setSalesMonth] = useState(() => new Date().getMonth() + 1);
  const [salesYear, setSalesYear] = useState(() => new Date().getFullYear());
  const [salesTopChannels, setSalesTopChannels] = useState([]);
  const [salesLoading, setSalesLoading] = useState(false);
  const [salesError, setSalesError] = useState("");
  const [salesHighlightedChannel, setSalesHighlightedChannel] = useState("");
  const [salesTooltip, setSalesTooltip] = useState({
    visible: false,
    name: "",
    value: 0,
    x: 0,
    y: 0,
  });
  const comparisonChartRef = useRef(null);
  const comparisonChartInstanceRef = useRef(null);

  const debugMode = searchParams.has("debug");

  useEffect(() => {
    setTopbarQuery("");
  }, [activeTab]);

  useEffect(() => {
    if (!session?.token) {
      router.replace("/");
    }
  }, [router, session]);

  useEffect(() => {
    if (!session?.token) return;
    let cancelled = false;

    async function loadProducts() {
      try {
        const items = await fetchScheduleProducts({ token: session.token });
        if (cancelled) return;

        const allowedItems = filterProductsByAllowed(items, session?.user);
        const normalized = allowedItems
          .map((product, index) => normalizeProduct(product, index))
          .filter((product) => product.id);

        setProducts(normalized);
        setSelectedProducts(normalized.map((product) => product.id));
        setPageError("");
      } catch (err) {
        if (cancelled) return;
        setProducts([]);
        setSelectedProducts([]);
        setPageError(err?.message || "Failed to load products.");
      } finally {
        if (!cancelled) {
          setProductsReady(true);
        }
      }
    }

    loadProducts();
    return () => {
      cancelled = true;
    };
  }, [session?.token, session?.user]);

  useEffect(() => {
    if (!session?.token || !productsReady) return;
    let cancelled = false;

    async function loadFocus() {
      const payload = { product: selectedProducts };
      if (debugMode) {
        setDebugText(`Payload: ${JSON.stringify(payload)}`);
      } else {
        setDebugText("");
      }

      try {
        const body = await fetchFocusV3({
          token: session.token,
          productIds: selectedProducts,
        });

        if (cancelled) return;

        const list = Array.isArray(body?.list) ? body.list : [];
        if (list.length === 0) {
          throw new Error("Empty response list.");
        }

        setFocusData({ list });
      } catch (err) {
        if (cancelled) return;
        setFocusData(FALLBACK);
      }
    }

    loadFocus();
    return () => {
      cancelled = true;
    };
  }, [debugMode, productsReady, selectedProducts, session?.token]);

  useEffect(() => {
    if (!session?.token || !productsReady) return;
    let cancelled = false;

    async function loadMonthly() {
      try {
        setMonthlyLoading(true);
        setMonthlyError("");
        const response = await fetchMonthlyComparisonV3({
          token: session.token,
          date: formatDateForComparisonApi(selectedMonth, 27, selectedYear),
          productIds: selectedProducts
        });
        if (cancelled) return;
        setMonthlyComparison({
          currentMonth: Array.isArray(response?.currentMonth) ? response.currentMonth : [],
          lastMonth: Array.isArray(response?.lastMonth) ? response.lastMonth : [],
        });
      } catch (err) {
        if (cancelled) return;
        setMonthlyComparison({ currentMonth: [], lastMonth: [] });
        setMonthlyError(err?.message || "Failed to load monthly chart.");
      } finally {
        if (!cancelled) {
          setMonthlyLoading(false);
        }
      }
    }

    loadMonthly();
    return () => {
      cancelled = true;
    };
  }, [productsReady, selectedMonth, selectedProducts, selectedYear, session?.token]);

  useEffect(() => {
    if (activeTab !== "monthly") return;
    if (!comparisonChartRef.current) return;
    if (monthlyLoading || monthlyError) return;
    if (selectedProducts.length === 0) return;

    const currentData = Array.isArray(monthlyComparison.currentMonth) ? monthlyComparison.currentMonth : [];
    const lastData = Array.isArray(monthlyComparison.lastMonth) ? monthlyComparison.lastMonth : [];
    if (currentData.length === 0 && lastData.length === 0) return;

    const labels = currentData.map((item, index) => item?.date || `Day ${index + 1}`);
    const currentValues = labels.map((_, index) => Number(currentData[index]?.total_pax) || 0);
    const lastValues = labels.map((_, index) => Number(lastData[index]?.total_pax) || 0);

    if (comparisonChartInstanceRef.current) {
      comparisonChartInstanceRef.current.destroy();
    }

    comparisonChartInstanceRef.current = new Chart(comparisonChartRef.current, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Current month",
            data: currentValues,
            borderColor: "#6366f1",
            backgroundColor: "#6366f1",
            borderWidth: 3,
            pointRadius: 0,
            pointHoverRadius: 7,
            pointHoverBackgroundColor: "#6366f1",
            pointHoverBorderColor: "#fff",
            pointHoverBorderWidth: 2,
            tension: 0.35,
            fill: false,
          },
          {
            label: "Last month",
            data: lastValues,
            borderColor: "#d1d5db",
            backgroundColor: "#d1d5db",
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 7,
            pointHoverBackgroundColor: "#d1d5db",
            pointHoverBorderColor: "#fff",
            pointHoverBorderWidth: 2,
            tension: 0.35,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: "index",
          intersect: false,
        },
        plugins: {
          legend: {
            display: true,
            position: "top",
            labels: {
              usePointStyle: true,
              pointStyle: "circle",
              padding: 18,
              color: "#677084",
              font: {
                size: 12,
              },
            },
          },
          tooltip: {
            backgroundColor: "#ffffff",
            titleColor: "#111827",
            bodyColor: "#4b5563",
            borderColor: "#e5e7eb",
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              title: () => "",
              beforeBody: (context) => {
                if (context.length < 2) return "";
                const current = context[0]?.raw || 0;
                const last = context[1]?.raw || 0;
                return formatChange(calculateChange(current, last));
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: "#98a2b3",
              font: { size: 11 },
              maxRotation: 45,
              minRotation: 45,
            },
            border: { display: false },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: "#98a2b3",
              font: { size: 11 },
            },
            grid: {
              color: "#eef2f7",
            },
            border: { display: false },
          },
        },
      },
    });

    return () => {
      if (comparisonChartInstanceRef.current) {
        comparisonChartInstanceRef.current.destroy();
        comparisonChartInstanceRef.current = null;
      }
    };
  }, [activeTab, monthlyComparison, monthlyError, monthlyLoading, selectedProducts]);

  useEffect(() => {
    if (!session?.token || !productsReady || activeTab !== "sales") return;

    if (selectedProducts.length === 0) {
      setSalesTopChannels([]);
      setSalesLoading(false);
      setSalesError("");
      return;
    }

    let cancelled = false;

    async function loadSales() {
      try {
        setSalesLoading(true);
        setSalesError("");
        const response = await fetchTopChannelV3({
          token: session.token,
          date: formatDateForComparisonApi(salesMonth, 15, salesYear),
          productIds: selectedProducts,
        });
        if (cancelled) return;
        setSalesTopChannels(Array.isArray(response?.topChannels) ? response.topChannels : []);
      } catch (err) {
        if (cancelled) return;
        setSalesTopChannels([]);
        setSalesError(err?.message || "Failed to load sales report.");
      } finally {
        if (!cancelled) {
          setSalesLoading(false);
        }
      }
    }

    loadSales();
    return () => {
      cancelled = true;
    };
  }, [activeTab, productsReady, salesMonth, salesYear, selectedProducts, session?.token]);

  const normalizedTopbarQuery = topbarQuery.trim().toLowerCase();

  const sourceList = useMemo(() => {
    const base = Array.isArray(focusData?.list) ? focusData.list : [];
    const filtered = base.filter((item) => {
      if (filter === "all") return true;
      return filter === "organic" ? Boolean(item?.organic) : !item?.organic;
    });

    const textFiltered =
      activeTab === "channels" && normalizedTopbarQuery
        ? filtered.filter((item) => {
            const sourceName = String(item?.name || "").toLowerCase();
            const productNames = (Array.isArray(item?.list) ? item.list : [])
              .map((product) => String(product?.bookings_product_var1 || ""))
              .join(" ")
              .toLowerCase();
            return `${sourceName} ${productNames}`.includes(normalizedTopbarQuery);
          })
        : filtered;

    return textFiltered
      .map((item) => ({ item, index: base.indexOf(item) }))
      .sort((a, b) => (Number(b.item?.total_paxs) || 0) - (Number(a.item?.total_paxs) || 0));
  }, [activeTab, filter, focusData, normalizedTopbarQuery]);

  const selectedSource = useMemo(() => {
    const current = focusData?.list?.[selectedIndex];
    if (current) return current;
    return focusData?.list?.[0] || null;
  }, [focusData, selectedIndex]);

  useEffect(() => {
    if (!focusData?.list?.[selectedIndex]) {
      setSelectedIndex(0);
    }
  }, [focusData, selectedIndex]);

  if (!session?.token) return null;

  const totals = computeTotals(focusData?.list || []);
  const maxSourcePax = Math.max(...sourceList.map(({ item }) => Number(item?.total_paxs) || 0), 1);

  function toggleProduct(productId) {
    setSelectedProducts((current) => {
      const next = new Set(current);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return Array.from(next);
    });
  }

  const detailProducts = useMemo(() => {
    const sorted = (selectedSource?.list || [])
      .slice()
      .sort((a, b) => (Number(b?.paxs) || 0) - (Number(a?.paxs) || 0));

    if (activeTab !== "channels" || !normalizedTopbarQuery) {
      return sorted;
    }

    return sorted.filter((item) =>
      String(item?.bookings_product_var1 || "").toLowerCase().includes(normalizedTopbarQuery)
    );
  }, [activeTab, normalizedTopbarQuery, selectedSource]);

  const maxDetailPax = Math.max(...detailProducts.map((item) => Number(item?.paxs) || 0), 1);
  const currentMonthData = monthlyComparison.currentMonth || [];
  const lastMonthData = monthlyComparison.lastMonth || [];
  const sortedSalesChannels = useMemo(
    () =>
      (Array.isArray(salesTopChannels) ? salesTopChannels : [])
        .slice()
        .sort((a, b) => (Number(b?.bookings_paxs) || 0) - (Number(a?.bookings_paxs) || 0)),
    [salesTopChannels]
  );

  const monthlySummary = useMemo(() => {
    const currentTotals = currentMonthData.map((item) => Number(item?.total_pax) || 0);
    const lastTotals = lastMonthData.map((item) => Number(item?.total_pax) || 0);
    const currentTotal = currentTotals.reduce((sum, value) => sum + value, 0);
    const lastTotal = lastTotals.reduce((sum, value) => sum + value, 0);
    const currentHighest = currentTotals.length > 0 ? Math.max(...currentTotals) : 0;
    const currentLowest = currentTotals.length > 0 ? Math.min(...currentTotals) : 0;
    const lastHighest = lastTotals.length > 0 ? Math.max(...lastTotals) : 0;
    const lastLowest = lastTotals.length > 0 ? Math.min(...lastTotals) : 0;

    return {
      currentTotal,
      currentHighest,
      currentLowest,
      lastTotal,
      lastHighest,
      lastLowest,
      totalChange: calculateChange(currentTotal, lastTotal),
      highestChange: calculateChange(currentHighest, lastHighest),
      lowestChange: calculateChange(currentLowest, lastLowest),
    };
  }, [currentMonthData, lastMonthData]);

  const filteredSalesChannels = useMemo(() => {
    if (activeTab !== "sales" || !normalizedTopbarQuery) {
      return sortedSalesChannels;
    }

    return sortedSalesChannels.filter((channel) =>
      String(channel?.bookings_booking_channel || "").toLowerCase().includes(normalizedTopbarQuery)
    );
  }, [activeTab, normalizedTopbarQuery, sortedSalesChannels]);

  const maxSalesValue = Math.max(
    ...filteredSalesChannels.map((item) => Number(item?.bookings_paxs) || 0),
    1
  );
  const salesTotalPassengers = filteredSalesChannels.reduce(
    (sum, item) => sum + (Number(item?.bookings_paxs) || 0),
    0
  );
  const activeTabMeta = TAB_META[activeTab] || TAB_META.channels;
  const allProductsSelected =
    products.length > 0 && selectedProducts.length === products.length;
  const selectedProductsCount = selectedProducts.length;
  const topbarPlaceholder =
    activeTab === "channels"
      ? "Search channels or products..."
      : activeTab === "monthly"
        ? "Search monthly comparison data..."
        : "Search sales channels...";

  function handleSelectAllProducts() {
    setSelectedProducts(products.map((product) => product.id));
  }

  const topbarInlineControls = useMemo(
    () => (
      <div className={styles.topbarInlineControls}>
        <button
          type="button"
          className={styles.productFilterOpenButton}
          onClick={() => setProductFilterOpen(true)}
        >
          <SlidersHorizontal size={14} />
          <span>Filter by Product</span>
        </button>
        {!allProductsSelected ? (
          <span className={styles.topbarBadge}>{`${selectedProductsCount} selected`}</span>
        ) : null}

        {activeTab === "channels" ? (
          <div className={styles.filters}>
            {[
              { id: "all", label: "All" },
              { id: "organic", label: "Organic" },
              { id: "ota", label: "OTA" },
            ].map((item) => (
              <button
                key={`topbar-filter-${item.id}`}
                type="button"
                className={filter === item.id ? styles.filterButtonActive : styles.filterButton}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        {activeTab === "monthly" ? (
          <div className={styles.monthlyDateSelectors}>
            <label className={styles.monthlyDateSelect}>
              <select
                value={selectedMonth}
                onChange={(event) => setSelectedMonth(Number(event.target.value))}
              >
                {MONTH_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.monthlyDateSelect}>
              <select
                value={selectedYear}
                onChange={(event) => setSelectedYear(Number(event.target.value))}
              >
                {Array.from({ length: 4 }, (_, index) => new Date().getFullYear() - 1 + index).map(
                  (year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  )
                )}
              </select>
            </label>
          </div>
        ) : null}

        {activeTab === "sales" ? (
          <div className={styles.salesDateSelector}>
            <label className={styles.salesDateSelect}>
              <select value={salesMonth} onChange={(event) => setSalesMonth(Number(event.target.value))}>
                {[
                  { value: 1, label: "January" },
                  { value: 2, label: "February" },
                  { value: 3, label: "March" },
                  { value: 4, label: "April" },
                  { value: 5, label: "May" },
                  { value: 6, label: "June" },
                  { value: 7, label: "July" },
                  { value: 8, label: "August" },
                  { value: 9, label: "September" },
                  { value: 10, label: "October" },
                  { value: 11, label: "November" },
                  { value: 12, label: "December" },
                ].map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.salesDateSelect}>
              <select value={salesYear} onChange={(event) => setSalesYear(Number(event.target.value))}>
                {Array.from({ length: 4 }, (_, index) => 2024 + index).map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
      </div>
    ),
    [
      activeTab,
      allProductsSelected,
      filter,
      salesMonth,
      salesYear,
      selectedMonth,
      selectedProductsCount,
      selectedYear,
    ]
  );

  useDashboardTopbar(
    useMemo(
      () => ({
        search: {
          mode: "local",
          value: topbarQuery,
          onChange: setTopbarQuery,
          placeholder: topbarPlaceholder,
          ariaLabel: `Search ${activeTabMeta.label}`,
        },
        inlineControls: topbarInlineControls,
        inlineControlsLabel: `${activeTabMeta.label} quick filters`,
      }),
      [activeTabMeta.label, topbarInlineControls, topbarPlaceholder, topbarQuery]
    )
  );

  return (
    <div className={styles.analyticsShell}>
      <section className={styles.settingsShell}>
        <aside className={styles.settingsNav}>
          <div className={styles.settingsNavTrack}>
            {[
              { id: "channels", label: "Channels", Icon: BarChart3 },
              { id: "monthly", label: "Monthly", Icon: Sparkles },
              { id: "sales", label: "Sales report", Icon: FileText },
            ].map((tab) => {
              const Icon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={activeTab === tab.id ? styles.settingsNavItemActive : styles.settingsNavItem}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span aria-hidden className={styles.settingsNavIcon}>
                    <Icon size={22} />
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className={styles.settingsContent}>
          <header className={styles.settingsContentHeader}>
            <h1>{activeTabMeta.label}</h1>
            <p>{activeTabMeta.subtitle}</p>
          </header>
          {pageError ? <p className={styles.error}>{pageError}</p> : null}
          {activeTab === "channels" && debugMode && debugText ? <p className={styles.debug}>{debugText}</p> : null}

          {activeTab === "channels" ? (
            <section className={styles.contentGrid}>
              <section className={styles.channelsTop}>
                <section className={styles.kpiGrid}>
                  <article className={styles.kpiCard}>
                    <p>Total pax</p>
                    <strong>{formatNumber(totals.total)}</strong>
                    <small>All sources combined</small>
                  </article>
                  <article className={styles.kpiCard}>
                    <p>Organic</p>
                    <strong>{formatNumber(totals.organic)}</strong>
                    <small>Direct and internal sources</small>
                  </article>
                  <article className={styles.kpiCard}>
                    <p>OTA</p>
                    <strong>{formatNumber(totals.ota)}</strong>
                    <small>Online travel agencies</small>
                  </article>
                </section>
              </section>

          <article className={styles.card}>
            <div className={styles.panelTitleRow}>
              <h2>Sources</h2>
            </div>

            <div className={styles.sourceList}>
              {sourceList.length > 0 ? (
                sourceList.map(({ item, index }, rankIndex) => {
                  const isActive = selectedSource && focusData?.list?.[index] === selectedSource;
                  const width = ((Number(item?.total_paxs) || 0) / maxSourcePax) * 100;
                  return (
                    <button
                      key={`${item?.name || "source"}-${index}`}
                      type="button"
                      className={isActive ? styles.sourceItemActive : styles.sourceItem}
                      onClick={() => setSelectedIndex(index)}
                    >
                      <span className={styles.sourceRank}>{rankIndex + 1}</span>
                      <span className={styles.sourceInfo}>
                        <span className={styles.sourceName}>{item?.name || "Unnamed"}</span>
                        <span className={styles.sourceMeta}>
                          {formatNumber(item?.total_paxs)} pax
                          <span className={item?.organic ? styles.tagOrganic : styles.tagOta}>
                            {item?.organic ? "Organic" : "OTA"}
                          </span>
                        </span>
                        <span className={styles.track}>
                          <span style={{ width: `${width}%` }} />
                        </span>
                      </span>
                      <strong className={styles.sourceTotal}>{formatNumber(item?.total_paxs)}</strong>
                    </button>
                  );
                })
              ) : (
                <p className={styles.loadingText}>No sources match the current filter and search.</p>
              )}
            </div>
          </article>

          <article className={styles.card}>
            <div className={styles.panelTitleRow}>
              <h2>{selectedSource?.name || "Details"}</h2>
              {selectedSource ? (
                <span className={selectedSource.organic ? styles.tagOrganic : styles.tagOta}>
                  {selectedSource.organic ? "Organic" : "OTA"}
                </span>
              ) : null}
            </div>

            <div className={styles.detailList}>
              {detailProducts.length > 0 ? (
                detailProducts.map((item, idx) => {
                  const width = ((Number(item?.paxs) || 0) / maxDetailPax) * 100;
                  return (
                    <div
                      key={`${item?.bookings_product_var1 || "detail"}-${idx}`}
                      className={styles.detailItem}
                    >
                      <p className={styles.detailName}>{item?.bookings_product_var1 || "Unnamed product"}</p>
                      <p className={styles.detailMeta}>{formatNumber(item?.paxs)} pax</p>
                      <span className={styles.track}>
                        <span style={{ width: `${width}%` }} />
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className={styles.loadingText}>No products match the current selection/search.</p>
              )}
            </div>
          </article>
            </section>
          ) : null}

          {activeTab === "monthly" ? (
            <section className={styles.monthlyComparisonCard}>
              <div className={styles.monthlyComparisonHeader}>
                <span className={styles.monthlyComparisonTitle}>Monthly Comparison</span>
              </div>

          <div className={styles.monthlyComparisonContent}>
            <div className={styles.monthlyChartSection}>
              {selectedProducts.length === 0 ? (
                <div className={styles.monthlyNoSelection}>Select at least one product to view data</div>
              ) : null}
              {selectedProducts.length > 0 && monthlyLoading ? (
                <div className={styles.monthlyLoading}>Loading data...</div>
              ) : null}
              {selectedProducts.length > 0 && !monthlyLoading && monthlyError ? (
                <div className={styles.monthlyError}>{monthlyError}</div>
              ) : null}
              {selectedProducts.length > 0 &&
              !monthlyLoading &&
              !monthlyError &&
              currentMonthData.length === 0 &&
              lastMonthData.length === 0 ? (
                <div className={styles.monthlyNoSelection}>No data available for this month.</div>
              ) : null}
              {selectedProducts.length > 0 &&
              !monthlyLoading &&
              !monthlyError &&
              (currentMonthData.length > 0 || lastMonthData.length > 0) ? (
                <div className={styles.monthlyChartContainer}>
                  <canvas ref={comparisonChartRef} />
                </div>
              ) : null}
            </div>

            <aside className={styles.monthlyStatsSidebar}>
              <div className={styles.monthlyStatsHeader}>
                <span className={styles.monthlyStatsTitle}>Monthly change</span>
                <span
                  className={
                    monthlySummary.totalChange >= 0
                      ? styles.changeBadgePositive
                      : styles.changeBadgeNegative
                  }
                >
                  {formatChange(monthlySummary.totalChange)}
                </span>
              </div>

              <table className={styles.comparisonTable}>
                <thead>
                  <tr>
                    <th />
                    <th>Total paxs</th>
                    <th>Lowest days</th>
                    <th>Highest days</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <div className={styles.rowLabel}>
                        <span className={`${styles.dot} ${styles.dotCurrent}`} />
                        Current month
                      </div>
                    </td>
                    <td>{formatNumber(monthlySummary.currentTotal)}</td>
                    <td>{formatNumber(monthlySummary.currentLowest)}</td>
                    <td>{formatNumber(monthlySummary.currentHighest)}</td>
                  </tr>
                  <tr>
                    <td>
                      <div className={styles.rowLabel}>
                        <span className={`${styles.dot} ${styles.dotLast}`} />
                        Last month
                      </div>
                    </td>
                    <td>{formatNumber(monthlySummary.lastTotal)}</td>
                    <td>{formatNumber(monthlySummary.lastLowest)}</td>
                    <td>{formatNumber(monthlySummary.lastHighest)}</td>
                  </tr>
                  <tr>
                    <td />
                    <td>
                      <span
                        className={
                          monthlySummary.totalChange >= 0
                            ? styles.miniBadgePositive
                            : styles.miniBadgeNegative
                        }
                      >
                        {formatChange(monthlySummary.totalChange)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          monthlySummary.lowestChange >= 0
                            ? styles.miniBadgePositive
                            : styles.miniBadgeNegative
                        }
                      >
                        {formatChange(monthlySummary.lowestChange)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          monthlySummary.highestChange >= 0
                            ? styles.miniBadgePositive
                            : styles.miniBadgeNegative
                        }
                      >
                        {formatChange(monthlySummary.highestChange)}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </aside>
          </div>
            </section>
          ) : null}

          {activeTab === "sales" ? (
            <section className={styles.salesReportCard}>
              <div className={styles.salesHeader}>
                <h2 className={styles.salesTitle}>Sales Report</h2>
              </div>

          <div className={styles.salesChartContainer}>
            {selectedProducts.length === 0 ? (
              <div className={styles.salesNoSelection}>Select at least one product to view data</div>
            ) : null}
            {selectedProducts.length > 0 && salesLoading ? (
              <div className={styles.salesLoading}>
                <span className={styles.salesSpinner} />
              </div>
            ) : null}
            {selectedProducts.length > 0 && !salesLoading && salesError ? (
              <div className={styles.salesError}>{salesError}</div>
            ) : null}
            {selectedProducts.length > 0 &&
            !salesLoading &&
            !salesError &&
            filteredSalesChannels.length === 0 ? (
              <div className={styles.salesNoSelection}>
                No channels found for the current filters and search.
              </div>
            ) : null}
            {selectedProducts.length > 0 &&
            !salesLoading &&
            !salesError &&
            filteredSalesChannels.length > 0 ? (
              <div className={styles.salesBubbleGrid}>
                {filteredSalesChannels.map((item, index) => {
                  const value = Number(item?.bookings_paxs) || 0;
                  const ratio = Math.sqrt(value / maxSalesValue);
                  const size = Math.max(26, Math.round(26 + (52 - 26) * ratio));
                  const channelName = item?.bookings_booking_channel || "Unknown";
                  const isIndigo = index % 2 === 0;
                  return (
                    <div
                      key={`${channelName}-${index}`}
                      className={`${styles.salesBubble} ${
                        isIndigo ? styles.salesBubbleIndigo : styles.salesBubbleGray
                      }`}
                      style={{ "--sales-bubble-size": `${size}px` }}
                      onMouseEnter={(event) => {
                        setSalesTooltip({
                          visible: true,
                          name: channelName,
                          value,
                          x: event.clientX + 15,
                          y: event.clientY - 10,
                        });
                        setSalesHighlightedChannel(channelName);
                      }}
                      onMouseMove={(event) =>
                        setSalesTooltip((current) => ({
                          ...current,
                          x: event.clientX + 15,
                          y: event.clientY - 10,
                        }))
                      }
                      onMouseLeave={() => {
                        setSalesTooltip((current) => ({
                          ...current,
                          visible: false,
                        }));
                        setSalesHighlightedChannel("");
                      }}
                    >
                      <span className={styles.salesBubbleLabel}>
                        {formatNumber(value)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div
            className={`${styles.salesTooltip} ${salesTooltip.visible ? styles.salesTooltipVisible : ""}`}
            style={{ left: `${salesTooltip.x}px`, top: `${salesTooltip.y}px` }}
          >
            <div className={styles.salesTooltipName}>{salesTooltip.name}</div>
            <div className={styles.salesTooltipValue}>{formatNumber(salesTooltip.value)} pax</div>
          </div>

          <div className={styles.salesStatsSection}>
            <div className={styles.salesStatIcon}>📊</div>
            <div className={styles.salesStatContent}>
              <div className={styles.salesStatLabel}>Total Passengers</div>
              <div className={styles.salesStatValue}>
                {formatNumber(salesTotalPassengers)}
              </div>
              <div className={styles.salesStatSubtext}>
                {filteredSalesChannels.length} channels
              </div>
            </div>
          </div>

          <div className={styles.salesChannelsList}>
            {filteredSalesChannels.map((channel, index) => (
              <div
                key={`${channel?.bookings_booking_channel || "channel"}-list-${index}`}
                className={
                  salesHighlightedChannel === (channel?.bookings_booking_channel || "")
                    ? `${styles.salesChannelItem} ${styles.salesChannelItemActive}`
                    : styles.salesChannelItem
                }
                onMouseEnter={() =>
                  setSalesHighlightedChannel(channel?.bookings_booking_channel || "")
                }
                onMouseLeave={() => setSalesHighlightedChannel("")}
              >
                <span className={styles.salesChannelName}>
                  {channel?.bookings_booking_channel || "Unknown"}
                </span>
                <span className={styles.salesChannelValue}>
                  {formatNumber(channel?.bookings_paxs)}
                </span>
              </div>
            ))}
          </div>
            </section>
          ) : null}

          {typeof document !== "undefined" && productFilterOpen
            ? createPortal(
                <div
                  className={styles.productFilterOverlay}
                  onClick={(event) => {
                    if (event.target === event.currentTarget) {
                      setProductFilterOpen(false);
                    }
                  }}
                >
                  <section
                    className={styles.productFilterModal}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Filter by product"
                  >
                    <h3 className={styles.productFilterModalTitle}>Filter by Product</h3>

                    <div className={styles.productFilterOptionList}>
                      <button
                        type="button"
                        className={
                          allProductsSelected ? styles.productFilterOptionSelected : styles.productFilterOption
                        }
                        onClick={handleSelectAllProducts}
                      >
                        <span>All Products</span>
                        {allProductsSelected ? (
                          <Check size={22} className={styles.productFilterOptionCheck} />
                        ) : null}
                      </button>

                      {products.map((product) => {
                        const isSelected = selectedProducts.includes(product.id);
                        return (
                          <button
                            key={`analytics-modal-${product.id}`}
                            type="button"
                            className={isSelected ? styles.productFilterOptionSelected : styles.productFilterOption}
                            onClick={() => toggleProduct(product.id)}
                          >
                            <span>{product.name}</span>
                            {isSelected ? (
                              <Check size={22} className={styles.productFilterOptionCheck} />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      className={styles.productFilterDoneButton}
                      onClick={() => setProductFilterOpen(false)}
                    >
                      Done
                    </button>
                  </section>
                </div>,
                document.body
              )
            : null}
        </section>
      </section>
    </div>
  );
}
