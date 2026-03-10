"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Menu, Search, Settings, X } from "lucide-react";
import { getStoredSession } from "@/lib/auth";
import {
  DEFAULT_DASHBOARD_TOPBAR_CONFIG,
  useDashboardTopbarConfig,
} from "@/lib/dashboard-topbar-store";
import { searchBookings } from "@/lib/xano-utilities";
import styles from "./app-topbar.module.css";

function getPrimaryLabel(item, index) {
  const candidates = [
    item?.customer_name,
    item?.customer,
    item?.name,
    item?.booking_confirmation_id,
    item?.bookingConfirmation_id,
    item?.reference,
    item?.internal_id,
  ];

  for (const value of candidates) {
    if (value == null) continue;
    const text = String(value).trim();
    if (!text) continue;
    return text;
  }

  return `Result ${index + 1}`;
}

function getStatusLabel(item) {
  const status = item?.status || item?.booking_status || item?.state;
  if (status == null) return "Booking";
  const text = String(status).trim();
  return text || "Booking";
}

function getMetaLabel(item) {
  const firstName =
    item?.fname ||
    item?.first_name ||
    item?.firstName ||
    "";
  const lastName =
    item?.lname ||
    item?.last_name ||
    item?.lastName ||
    "";

  const fullName = `${String(firstName).trim()} ${String(lastName).trim()}`.trim();

  const rawTimestamp =
    item?.date_timestamp ??
    item?.dateTimestamp ??
    item?.booking_date ??
    item?.date ??
    item?.start_date;

  let formattedDate = "";
  if (rawTimestamp != null && rawTimestamp !== "") {
    let timestamp = rawTimestamp;
    const asNumber = Number(rawTimestamp);
    if (!Number.isNaN(asNumber)) {
      timestamp = asNumber > 1_000_000_000_000 ? asNumber : asNumber * 1000;
    }
    const parsed = new Date(timestamp);
    if (!Number.isNaN(parsed.getTime())) {
      formattedDate = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(parsed);
    }
  }

  const bookingChannel =
    item?.booking_channel ||
    item?.bookingChannel ||
    item?.channel ||
    "";

  const parts = [];
  if (fullName) parts.push(fullName);
  if (formattedDate) parts.push(formattedDate);
  if (bookingChannel) parts.push(String(bookingChannel));

  return parts.join(" • ");
}

function getItemKey(item, index) {
  return (
    item?.id ||
    item?.internal_id ||
    item?.bookingConfirmation_id ||
    item?.booking_confirmation_id ||
    `${item?.reference || "result"}-${index}`
  );
}

export default function AppTopBar({ title, onOpenSidebar }) {
  const topbarConfig = useDashboardTopbarConfig();
  const searchConfig = topbarConfig?.search || DEFAULT_DASHBOARD_TOPBAR_CONFIG.search;
  const [remoteQuery, setRemoteQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [results, setResults] = useState([]);
  const panelRef = useRef(null);
  const searchMode = searchConfig?.mode === "local" ? "local" : "remote";
  const popupEnabled =
    searchMode === "remote" ? searchConfig?.popupEnabled !== false : Boolean(searchConfig?.popupEnabled);
  const searchDisabled = Boolean(searchConfig?.disabled);
  const minLengthValue = Number(searchConfig?.minLength);
  const minSearchLength =
    Number.isFinite(minLengthValue) && minLengthValue > 0 ? Math.trunc(minLengthValue) : 2;

  const query =
    searchMode === "local"
      ? typeof searchConfig?.value === "string"
        ? searchConfig.value
        : ""
      : remoteQuery;

  const placeholder =
    typeof searchConfig?.placeholder === "string" && searchConfig.placeholder.trim()
      ? searchConfig.placeholder
      : DEFAULT_DASHBOARD_TOPBAR_CONFIG.search.placeholder;
  const ariaLabel =
    typeof searchConfig?.ariaLabel === "string" && searchConfig.ariaLabel.trim()
      ? searchConfig.ariaLabel
      : DEFAULT_DASHBOARD_TOPBAR_CONFIG.search.ariaLabel;
  const emptyText =
    typeof searchConfig?.emptyText === "string" && searchConfig.emptyText.trim()
      ? searchConfig.emptyText
      : DEFAULT_DASHBOARD_TOPBAR_CONFIG.search.emptyText;

  const controls = topbarConfig?.controls || null;
  const controlsLabel =
    typeof topbarConfig?.controlsLabel === "string" && topbarConfig.controlsLabel.trim()
      ? topbarConfig.controlsLabel
      : `${title} controls`;
  const inlineControls = topbarConfig?.inlineControls || null;
  const inlineControlsLabel =
    typeof topbarConfig?.inlineControlsLabel === "string" && topbarConfig.inlineControlsLabel.trim()
      ? topbarConfig.inlineControlsLabel
      : `${title} quick controls`;

  const trimmedQuery = query.trim();
  const visibleResults = useMemo(() => results.slice(0, 8), [results]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (!panelRef.current) return;
      if (!panelRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleEsc(event) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  useEffect(() => {
    if (!popupEnabled || searchMode !== "remote" || searchDisabled || !open) return undefined;

    if (!trimmedQuery) {
      setStatus("idle");
      setError("");
      setResults([]);
      return undefined;
    }

    if (trimmedQuery.length < minSearchLength) {
      setStatus("idle");
      setError("");
      setResults([]);
      return undefined;
    }

    let cancelled = false;
    const timeoutId = window.setTimeout(async () => {
      const session = getStoredSession();
      const token = session?.token;
      if (!token) {
        if (!cancelled) {
          setStatus("error");
          setError("Session expired. Please log in again.");
          setResults([]);
        }
        return;
      }

      setStatus("loading");
      setError("");

      try {
        const response = await searchBookings({ query: trimmedQuery, token });
        if (cancelled) return;
        setResults(Array.isArray(response?.items) ? response.items : []);
        setStatus("success");
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setError(err?.message || "Search failed.");
        setResults([]);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [minSearchLength, open, popupEnabled, searchDisabled, searchMode, trimmedQuery]);

  useEffect(() => {
    if (popupEnabled && searchMode === "remote" && !searchDisabled) return;
    setOpen(false);
    setStatus("idle");
    setError("");
    setResults([]);
  }, [popupEnabled, searchDisabled, searchMode]);

  function updateQuery(nextValue) {
    if (searchDisabled) return;

    if (searchMode === "local") {
      if (typeof searchConfig?.onChange === "function") {
        searchConfig.onChange(nextValue);
      }
    } else {
      setRemoteQuery(nextValue);
    }

    if (popupEnabled) {
      setOpen(true);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (searchDisabled) return;

    if (typeof searchConfig?.onSubmit === "function") {
      searchConfig.onSubmit(trimmedQuery);
    }

    if (popupEnabled) {
      setOpen(true);
    }
  }

  return (
    <div className={styles.wrapper} ref={panelRef}>
      <div className={`${styles.topBar} ${inlineControls ? styles.topBarWithInlineControls : ""}`}>
        <div className={styles.searchRail}>
          {onOpenSidebar ? (
            <button
              type="button"
              className={styles.menuButton}
              onClick={onOpenSidebar}
              aria-label="Open sidebar"
            >
              <Menu size={18} />
            </button>
          ) : null}

          <form className={styles.searchForm} onSubmit={handleSubmit} role="search">
            <Search size={16} className={styles.searchIcon} />
            <input
              type="search"
              className={styles.searchInput}
              placeholder={placeholder}
              value={query}
              onFocus={() => {
                if (popupEnabled && !searchDisabled) {
                  setOpen(true);
                }
              }}
              onChange={(event) => updateQuery(event.target.value)}
              aria-label={ariaLabel}
              disabled={searchDisabled}
            />
          </form>
        </div>

        {inlineControls ? (
          <section className={styles.inlineControls} aria-label={inlineControlsLabel}>
            {inlineControls}
          </section>
        ) : null}

        <nav className={styles.actions} aria-label="Top actions">
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Settings"
            title="Settings"
          >
            <Settings size={18} />
          </button>
        </nav>
      </div>

      {popupEnabled && open ? (
        <section className={styles.popup} aria-label="Search results panel">
          <div className={styles.popupHeader}>
            <p>Search results</p>
            <button type="button" className={styles.popupClose} onClick={() => setOpen(false)}>
              <X size={14} />
            </button>
          </div>

          {!trimmedQuery ? (
            <p className={styles.popupState}>{emptyText}</p>
          ) : trimmedQuery.length < minSearchLength ? (
            <p className={styles.popupState}>Type at least {minSearchLength} characters.</p>
          ) : status === "loading" ? (
            <p className={styles.popupState}>Searching...</p>
          ) : status === "error" ? (
            <p className={`${styles.popupState} ${styles.popupError}`}>{error}</p>
          ) : visibleResults.length === 0 ? (
            <p className={styles.popupState}>No results found.</p>
          ) : (
            <>
              <div className={styles.resultList}>
                {visibleResults.map((item, index) => (
                  <article key={getItemKey(item, index)} className={styles.resultRow}>
                    <div>
                      <p className={styles.resultTitle}>{getPrimaryLabel(item, index)}</p>
                      <p className={styles.resultMeta}>{getMetaLabel(item) || "Booking result"}</p>
                    </div>
                    <span className={styles.resultStatus}>{getStatusLabel(item)}</span>
                  </article>
                ))}
              </div>

              {results.length > visibleResults.length ? (
                <p className={styles.popupFooter}>
                  Showing first {visibleResults.length} of {results.length} results
                </p>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      <div className={styles.titleRow}>
        <h1 className={styles.title}>{title}</h1>
      </div>

      {controls ? (
        <section className={styles.contextRow} aria-label={controlsLabel}>
          {controls}
        </section>
      ) : null}
    </div>
  );
}
