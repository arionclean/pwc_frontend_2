"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  CheckSquare,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Pencil,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { getStoredSession } from "@/lib/auth";
import { useDashboardTopbar } from "@/lib/dashboard-topbar-store";
import { filterProductsByAllowed, getProductKeys } from "@/lib/product-access";
import {
  fetchBookingsQueryAllV5,
  fetchScheduleProducts,
} from "@/lib/xano-bookings";
import styles from "./page.module.css";

function getTodayDateInputValue() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function normalizeText(value) {
  if (value == null) return "";
  return String(value).trim();
}

function isLikelyXanoId(value) {
  if (value == null) return false;
  return /^\d{6,}x\d{6,}$/i.test(String(value).trim());
}

function normalizeColor(value) {
  const text = normalizeText(value);
  if (!text) return "";

  const hex = text.startsWith("#") ? text : `#${text}`;
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return "";
  return hex;
}

function toSoftRowColor(value) {
  const normalized = normalizeColor(value);
  if (!normalized) return "";

  let hex = normalized.slice(1);
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((char) => `${char}${char}`)
      .join("");
  }
  if (hex.length === 8) {
    hex = hex.slice(0, 6);
  }
  if (hex.length !== 6) return "";

  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  if ([red, green, blue].some((valuePart) => Number.isNaN(valuePart))) return "";

  return `rgba(${red}, ${green}, ${blue}, 0.24)`;
}

function normalizeProductOption(product, index) {
  const keys = getProductKeys(product);
  const id =
    normalizeText(product?.internal_id) ||
    normalizeText(product?.products_variation_id) ||
    normalizeText(product?.id) ||
    keys[0] ||
    `product-${index + 1}`;

  const rawName =
    normalizeText(product?.product_name) ||
    normalizeText(product?.short_name) ||
    normalizeText(product?.product);

  const name = rawName && !isLikelyXanoId(rawName) ? rawName : `Product ${index + 1}`;
  const color = normalizeColor(product?.color);

  return {
    id,
    name,
    color,
    keys: Array.from(new Set([id, ...keys.map((key) => normalizeText(key)).filter(Boolean)])),
  };
}

function getBookingKey(booking, index) {
  return (
    booking?.id ||
    booking?.internal_id ||
    booking?.booking_reference ||
    booking?.bookingConfirmation_id ||
    `booking-${index}`
  );
}

function getBookingRef(booking) {
  const candidates = [
    booking?.booking_reference,
    booking?.internal_id,
    booking?.bookingConfirmation_id,
    booking?.id,
  ];

  for (const value of candidates) {
    const text = normalizeText(value);
    if (text) return text;
  }

  return "-";
}

function getPrivacyBookingRef(booking) {
  const numericText = normalizeText(booking?.id);
  if (/^\d+$/.test(numericText)) {
    return numericText;
  }

  return getBookingRef(booking);
}

function getCustomerLabel(booking) {
  const direct = normalizeText(booking?.customer_name);
  if (direct) return direct;

  const first = normalizeText(booking?.Fname || booking?.fname || booking?.first_name);
  const last = normalizeText(booking?.Lname || booking?.lname || booking?.last_name);
  const fullName = `${first} ${last}`.trim();
  return fullName || "Unknown customer";
}

function getBookingPaxs(booking) {
  const direct = Number(booking?.paxs);
  if (Number.isFinite(direct)) return Math.max(Math.trunc(direct), 0);

  const adult = Number(booking?.adult) || 0;
  const child = Number(booking?.child) || 0;
  const infant = Number(booking?.infant) || 0;
  return Math.max(Math.trunc(adult + child + infant), 0);
}

function hasDocumentAction(booking) {
  return Boolean(
    normalizeText(booking?.bookingConfirmation_id) ||
      normalizeText(booking?.internal_id) ||
      normalizeText(booking?.booking_reference)
  );
}

function hasImageAction(booking) {
  if (Array.isArray(booking?.image_url)) {
    return booking.image_url.some((item) => normalizeText(item));
  }
  return Boolean(normalizeText(booking?.image_url));
}

function formatGroupTitle(group) {
  const displayDate = normalizeText(group?.display_date);
  if (displayDate) return displayDate;

  const timestamp = Number(group?.date);
  if (!Number.isFinite(timestamp)) return "Unknown time";

  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return "Unknown time";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

function getChannelTone(booking) {
  const channel = normalizeText(booking?.booking_channel).toLowerCase();

  if (channel.includes("viator") || channel.includes("getyourguide")) {
    return "ota";
  }

  if (channel.includes("kiosk") || channel.includes("cash") || channel.includes("card")) {
    return "manual";
  }

  return "direct";
}

function matchesBooking(booking, query) {
  if (!query) return true;

  const haystack = [
    booking?.booking_reference,
    booking?.internal_id,
    booking?.customer_name,
    booking?.Fname,
    booking?.Lname,
    booking?.phone,
    booking?.email,
    booking?.booking_channel,
    booking?.product_var,
    booking?.supplier,
    booking?.status,
  ]
    .map((value) => normalizeText(value).toLowerCase())
    .filter(Boolean)
    .join(" ");

  return haystack.includes(query);
}

function getCountLabel(count) {
  return `${count} of ${count}`;
}

function getProductLabel(booking) {
  const candidates = [booking?.product_var, booking?.product_name, booking?.product];
  for (const value of candidates) {
    const text = normalizeText(value);
    if (text) return text;
  }
  return "-";
}

export default function BookingsPage() {
  const router = useRouter();
  const session = useMemo(() => getStoredSession(), []);

  const [selectedDate, setSelectedDate] = useState(getTodayDateInputValue);
  const [query, setQuery] = useState("");
  const [privacyMode, setPrivacyMode] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [groups, setGroups] = useState([]);
  const [reloadToken, setReloadToken] = useState(0);

  const [productOptions, setProductOptions] = useState([]);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [allProductsMode, setAllProductsMode] = useState(true);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [productsReady, setProductsReady] = useState(false);
  const [productsError, setProductsError] = useState("");

  useEffect(() => {
    if (!session?.token) {
      router.replace("/");
    }
  }, [router, session]);

  useEffect(() => {
    if (!session?.token) return;

    let cancelled = false;

    async function loadProductOptions() {
      setProductsReady(false);
      setProductsError("");

      try {
        const products = await fetchScheduleProducts({ token: session.token });
        if (cancelled) return;

        const allowedProducts = filterProductsByAllowed(products, session?.user);
        const normalized = allowedProducts
          .map((product, index) => normalizeProductOption(product, index))
          .filter((product) => product.id);

        const dedupedMap = new Map();
        for (const product of normalized) {
          if (!dedupedMap.has(product.id)) {
            dedupedMap.set(product.id, product);
            continue;
          }

          const current = dedupedMap.get(product.id);
          const mergedKeys = Array.from(new Set([...(current?.keys || []), ...(product?.keys || [])]));
          dedupedMap.set(product.id, {
            ...current,
            keys: mergedKeys,
            color: current?.color || product?.color || "",
          });
        }
        const deduped = Array.from(dedupedMap.values());

        setProductOptions(deduped);
        setAllProductsMode(true);
        setSelectedProducts([]);
      } catch (err) {
        if (cancelled) return;
        setProductOptions([]);
        setAllProductsMode(true);
        setSelectedProducts([]);
        setProductsError(err?.message || "Failed to load allowed products.");
      } finally {
        if (!cancelled) {
          setProductsReady(true);
        }
      }
    }

    loadProductOptions();

    return () => {
      cancelled = true;
    };
  }, [session?.token, session?.user]);

  useEffect(() => {
    if (!session?.token || !productsReady) return;

    const productIds = allProductsMode ? [] : selectedProducts;

    if (!allProductsMode && productIds.length === 0) {
      setGroups([]);
      setStatus("success");
      setError("");
      return;
    }

    let cancelled = false;

    async function loadBookings() {
      setStatus("loading");
      setError("");

      try {
        const data = await fetchBookingsQueryAllV5({
          token: session.token,
          date: selectedDate,
          productIds,
        });

        if (cancelled) return;

        setGroups(Array.isArray(data) ? data : []);
        setStatus("success");
      } catch (err) {
        if (cancelled) return;

        setGroups([]);
        setStatus("error");
        setError(err?.message || "Failed to load bookings.");
      }
    }

    loadBookings();

    return () => {
      cancelled = true;
    };
  }, [allProductsMode, productsReady, reloadToken, selectedDate, selectedProducts, session?.token]);

  useEffect(() => {
    if (!privacyMode) return;
    setFilterModalOpen(false);
    if (query) {
      setQuery("");
    }
  }, [privacyMode, query]);

  const filteredGroups = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return groups;

    return groups
      .map((group) => ({
        ...group,
        bookings: (Array.isArray(group?.bookings) ? group.bookings : []).filter((booking) =>
          matchesBooking(booking, normalizedQuery)
        ),
      }))
      .filter((group) => group.bookings.length > 0);
  }, [groups, query]);

  const totalVisible = useMemo(
    () => filteredGroups.reduce((sum, group) => sum + group.bookings.length, 0),
    [filteredGroups]
  );

  const allProductIds = useMemo(() => productOptions.map((product) => product.id), [productOptions]);
  const selectedSet = useMemo(() => new Set(selectedProducts), [selectedProducts]);
  const productColorMap = useMemo(() => {
    const entries = new Map();

    for (const product of productOptions) {
      const keys = Array.isArray(product?.keys) ? product.keys : [];
      const softColor = toSoftRowColor(product?.color);
      if (!softColor) continue;

      keys.forEach((key) => {
        const normalizedKey = normalizeText(key);
        if (normalizedKey) {
          entries.set(normalizedKey, softColor);
        }
      });
    }

    return entries;
  }, [productOptions]);

  function toggleProduct(productId) {
    setAllProductsMode(false);
    setSelectedProducts((current) => {
      const next = new Set(current);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }

      return allProductIds.filter((id) => next.has(id));
    });
  }

  function selectAllProducts() {
    setAllProductsMode(true);
    setSelectedProducts([]);
  }

  const selectedCount = selectedProducts.length;
  const topbarInlineControls = useMemo(
    () => (
      <div className={styles.topbarInlineControls}>
        <button
          type="button"
          className={styles.privacyButton}
          onClick={() => setPrivacyMode((current) => !current)}
          aria-pressed={privacyMode}
        >
          <span>Privacy mode</span>
          {privacyMode ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>

        <label className={styles.dateControl}>
          <CalendarDays size={15} />
          <input
            type="date"
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
            aria-label="Filter bookings by date"
          />
        </label>

        {!privacyMode ? (
          <>
            <button
              type="button"
              className={styles.filterOpenButton}
              onClick={() => setFilterModalOpen(true)}
            >
              <SlidersHorizontal size={14} />
              <span>Filter by Product</span>
            </button>
            {!allProductsMode ? (
              <span className={styles.inlineSummary}>{`${selectedCount} selected`}</span>
            ) : null}
          </>
        ) : null}
      </div>
    ),
    [
      allProductsMode,
      privacyMode,
      selectedCount,
      selectedDate,
    ]
  );

  useDashboardTopbar(
    useMemo(
      () => ({
        search: {
          mode: "local",
          value: query,
          onChange: setQuery,
          placeholder: privacyMode
            ? "Search disabled while Privacy mode is on"
            : "Search booking reference, customer, phone...",
          ariaLabel: "Search bookings list",
          disabled: privacyMode,
        },
        inlineControls: topbarInlineControls,
        inlineControlsLabel: "Bookings quick filters",
      }),
      [privacyMode, query, topbarInlineControls]
    )
  );

  if (!session?.token) return null;

  return (
    <section className={styles.page}>
      {!privacyMode ? (
        <div className={styles.summaryRow}>
          <p className={styles.summaryText}>
            {status === "loading" ? "Loading bookings..." : `${totalVisible.toLocaleString()} bookings`}
          </p>
          {query.trim() ? <p className={styles.summaryFilter}>Filtered by "{query.trim()}"</p> : null}
        </div>
      ) : null}

      {!privacyMode && productsError ? <p className={styles.filterStateError}>{productsError}</p> : null}
      {!privacyMode && !productsError && productsReady && productOptions.length === 0 ? (
        <p className={styles.filterState}>No allowed products found for this user.</p>
      ) : null}

      <div className={`${styles.listViewport} ${privacyMode ? styles.listViewportPrivacy : ""}`}>
        {status === "error" ? (
          <div className={styles.stateCard}>
            <p>{error}</p>
            <button
              type="button"
              className={styles.retryButton}
              onClick={() => setReloadToken((current) => current + 1)}
            >
              Retry
            </button>
          </div>
        ) : null}

        {status === "loading" ? (
          <div className={styles.loadingRows} aria-hidden>
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={`skeleton-${index}`} className={styles.skeletonRow} />
            ))}
          </div>
        ) : null}

        {status !== "loading" && status !== "error" && filteredGroups.length === 0 ? (
          <div className={styles.stateCard}>
            <p>No bookings found for this date/search/product combination.</p>
          </div>
        ) : null}

        {status !== "loading" && status !== "error" ? (
          <div className={styles.groups}>
            {filteredGroups.map((group, groupIndex) => {
              const groupBookings = Array.isArray(group?.bookings) ? group.bookings : [];
              return (
                <section
                  key={`${group?.display_date || "group"}-${group?.date || groupIndex}`}
                  className={styles.group}
                >
                  <header className={styles.groupHeader}>
                    <h2>{formatGroupTitle(group)}</h2>
                    {!privacyMode ? <strong>{getCountLabel(groupBookings.length)}</strong> : null}
                  </header>

                  <div className={styles.rows}>
                    {groupBookings.map((booking, bookingIndex) => {
                      const tone = getChannelTone(booking);
                      const reference = privacyMode ? getPrivacyBookingRef(booking) : getBookingRef(booking);
                      const customer = getCustomerLabel(booking);
                      const phone = normalizeText(booking?.phone) || "-";
                      const channel = normalizeText(booking?.booking_channel) || "-";
                      const paxs = getBookingPaxs(booking);
                      const product = getProductLabel(booking);
                      const productKey = normalizeText(booking?.product) || normalizeText(booking?.products_variation_id);
                      const productColor = productColorMap.get(productKey);
                      const showDocAction = hasDocumentAction(booking);
                      const showImageAction = hasImageAction(booking);
                      const peek = booking?.peek === true;

                      return (
                        <article
                          key={getBookingKey(booking, bookingIndex)}
                          className={`${styles.row} ${privacyMode ? styles.rowPrivacy : ""} ${productColor ? styles.rowProductColor : tone === "ota" ? styles.rowOta : tone === "manual" ? styles.rowManual : styles.rowDirect}`}
                          style={productColor ? { "--product-row-color": productColor } : undefined}
                        >
                          <p className={styles.ref} title={reference}>
                            {reference}
                          </p>

                          <p className={styles.customer} title={customer}>
                            {customer}
                          </p>

                          <p className={styles.phone} title={phone}>
                            {phone}
                          </p>

                          {!privacyMode ? (
                            <p className={styles.channel} title={channel}>
                              {channel}
                            </p>
                          ) : null}

                          <p className={styles.pax}>{paxs}</p>

                          <div
                            className={styles.checked}
                            aria-label={booking?.checked ? "Checked in" : "Not checked in"}
                          >
                            {booking?.checked ? <CheckSquare size={16} /> : <Square size={16} />}
                          </div>

                          {!privacyMode ? (
                            <p className={styles.product} title={product}>
                              {product}
                            </p>
                          ) : null}

                          <div className={styles.actions}>
                            {showDocAction ? (
                              <button type="button" className={styles.iconButton} aria-label="Open booking details">
                                <FileText size={15} />
                              </button>
                            ) : null}
                            <button type="button" className={styles.iconButton} aria-label="Edit booking">
                              <Pencil size={15} />
                            </button>
                            {showImageAction ? (
                              <button type="button" className={styles.iconButton} aria-label="Open booking images">
                                <ImageIcon size={15} />
                              </button>
                            ) : null}
                          </div>

                          {!privacyMode ? (
                            <div className={styles.peekWrap}>
                              <span className={peek ? styles.peekBadge : styles.peekBadgeMuted}>
                                {peek ? "added to Peek" : "not in Peek"}
                              </span>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        ) : null}
      </div>

      {filterModalOpen ? (
        <div
          className={styles.filterOverlay}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setFilterModalOpen(false);
            }
          }}
        >
          <section className={styles.filterModal} role="dialog" aria-modal="true" aria-label="Filter by product">
            <h3 className={styles.filterModalTitle}>Filter by Product</h3>

            <div className={styles.filterOptionList}>
              <button
                type="button"
                className={allProductsMode ? styles.filterOptionSelected : styles.filterOption}
                onClick={selectAllProducts}
              >
                <span>All Products</span>
                {allProductsMode ? <Check size={22} className={styles.filterOptionCheck} /> : null}
              </button>

              {productOptions.map((product) => {
                const isSelected = !allProductsMode && selectedSet.has(product.id);
                return (
                  <button
                    key={`modal-${product.id}`}
                    type="button"
                    className={isSelected ? styles.filterOptionSelected : styles.filterOption}
                    onClick={() => toggleProduct(product.id)}
                  >
                    <span className={styles.filterOptionLabel}>
                      {product.color ? (
                        <span
                          aria-hidden
                          className={styles.productColorDot}
                          style={{ background: product.color }}
                        />
                      ) : null}
                      {product.name}
                    </span>
                    {isSelected ? <Check size={22} className={styles.filterOptionCheck} /> : null}
                  </button>
                );
              })}
            </div>

            <button type="button" className={styles.filterDoneButton} onClick={() => setFilterModalOpen(false)}>
              Done
            </button>
          </section>
        </div>
      ) : null}
    </section>
  );
}
