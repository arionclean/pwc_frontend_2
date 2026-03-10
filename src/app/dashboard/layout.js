"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarCheck,
  CalendarDays,
  Check,
  LayoutDashboard,
  LineChart,
  LogOut,
  MoreHorizontal,
  Settings,
  SlidersHorizontal,
  Ticket,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { clearSession, getStoredSession } from "@/lib/auth";
import { filterProductsByAllowed } from "@/lib/product-access";
import { fetchAlltimeV2, fetchMonthlyChangeV4 } from "@/lib/xano-reports";
import AppTopBar from "@/components/app-topbar";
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

function getWorkspaceLabel(user) {
  if (!user || typeof user !== "object") return "Primewillcall";

  const candidates = [
    user.company_name,
    user.business_name,
    user.team_name,
    typeof user.company === "string" ? user.company : user.company?.name,
    user.name,
  ];

  for (const value of candidates) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    if (/^\d{6,}x\d{6,}$/i.test(trimmed)) continue;
    return trimmed;
  }

  return "Primewillcall";
}

function toTitleCase(value) {
  return String(value)
    .split(/[-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getPageTitle(pathname) {
  if (!pathname) return "Dashboard";
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname.startsWith("/dashboard/schedule")) return "Schedule";
  if (pathname.startsWith("/dashboard/bookings")) return "Bookings";

  const lastSegment = pathname.split("/").filter(Boolean).pop();
  if (!lastSegment || lastSegment === "dashboard") return "Dashboard";
  return toTitleCase(lastSegment);
}

export default function DashboardLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const session = useMemo(() => getStoredSession(), []);
  const workspaceLabel = useMemo(() => getWorkspaceLabel(session?.user), [session?.user]);
  const pageTitle = useMemo(() => getPageTitle(pathname), [pathname]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [avatarErrored, setAvatarErrored] = useState(false);
  const [sidebarProductPanelOpen, setSidebarProductPanelOpen] = useState(false);
  const [allowedProducts, setAllowedProducts] = useState([]);
  const [sidebarSelectedProducts, setSidebarSelectedProducts] = useState([]);
  const [allTimeTotal, setAllTimeTotal] = useState(0);
  const [allTimeError, setAllTimeError] = useState("");
  const [allTimeLoading, setAllTimeLoading] = useState(false);

  const sidebarMetricRef = useRef(null);

  useEffect(() => {
    if (!session?.token) {
      router.replace("/");
    }
  }, [router, session]);

  const profilePhotoUrl =
    typeof session?.user?.profile_photo_url === "string" ? session.user.profile_photo_url.trim() : "";

  useEffect(() => {
    setAvatarErrored(false);
  }, [profilePhotoUrl]);

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileSidebarOpen) return undefined;
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = previousOverflow;
    };
  }, [mobileSidebarOpen]);

  useEffect(() => {
    if (!sidebarProductPanelOpen) return undefined;

    function handleOutsideClick(event) {
      if (!sidebarMetricRef.current) return;
      if (!sidebarMetricRef.current.contains(event.target)) {
        setSidebarProductPanelOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [sidebarProductPanelOpen]);

  useEffect(() => {
    if (!session?.token) return undefined;
    let cancelled = false;

    async function loadSidebarProducts() {
      try {
        const response = await fetchMonthlyChangeV4({
          token: session.token,
          date: getTodayDateInputValue(),
        });

        if (cancelled) return;

        const normalizedProducts = filterProductsByAllowed(response.products, session?.user)
          .map((product, index) => normalizeProduct(product, index))
          .filter((product) => product.id);

        setAllowedProducts(normalizedProducts);

        setSidebarSelectedProducts((current) => {
          const initialIds = normalizedProducts.map((product) => product.id);
          if (initialIds.length === 0) return [];
          if (current.length === 0) return initialIds;

          const allowedIds = new Set(initialIds);
          const filtered = current.filter((id) => allowedIds.has(id));
          return filtered.length > 0 ? filtered : initialIds;
        });
      } catch {
        if (cancelled) return;
        setAllowedProducts([]);
        setSidebarSelectedProducts([]);
      }
    }

    loadSidebarProducts();

    return () => {
      cancelled = true;
    };
  }, [session?.token, session?.user]);

  const loadAllTimeTotal = useCallback(
    async (overrideProductIds) => {
      if (!session?.token) return;

      const sourceIds =
        overrideProductIds !== undefined
          ? overrideProductIds
          : sidebarSelectedProducts.length > 0
            ? sidebarSelectedProducts
            : allowedProducts.map((product) => product.id);

      let normalizedIds = Array.isArray(sourceIds)
        ? sourceIds.filter((id) => id != null && String(id).trim() !== "").map(String)
        : [];

      if (normalizedIds.length === 0 && allowedProducts.length > 0) {
        normalizedIds = allowedProducts
          .map((product) => product.id)
          .filter((id) => id != null && String(id).trim() !== "")
          .map(String);
      }

      if (normalizedIds.length === 0) {
        setAllTimeTotal(0);
        setAllTimeError("");
        return;
      }

      try {
        setAllTimeLoading(true);
        setAllTimeError("");
        const response = await fetchAlltimeV2({
          token: session.token,
          productIds: normalizedIds,
        });
        setAllTimeTotal(Number(response?.total) || 0);
      } catch {
        setAllTimeError("Failed to load");
      } finally {
        setAllTimeLoading(false);
      }
    },
    [allowedProducts, session?.token, sidebarSelectedProducts]
  );

  useEffect(() => {
    if (!session?.token) return;
    if (allowedProducts.length === 0 && sidebarSelectedProducts.length === 0) return;
    loadAllTimeTotal(sidebarSelectedProducts);
  }, [allowedProducts.length, loadAllTimeTotal, session?.token, sidebarSelectedProducts]);

  if (!session?.token) return null;

  const allTimeYear = String(new Date().getFullYear());
  const avatarSrc = !avatarErrored && profilePhotoUrl ? profilePhotoUrl : "/pwc-logo.svg";
  const sidebarSelectedProductsSet = new Set(sidebarSelectedProducts);
  const sidebarItems = [
    { label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
    { label: "Availability", icon: CalendarCheck },
    { label: "Schedule", icon: Ticket, path: "/dashboard/schedule" },
    { label: "Analytics", icon: LineChart, path: "/dashboard/analytics" },
    { label: "Bookings", icon: CalendarDays, path: "/dashboard/bookings" },
    { label: "Settings", icon: Settings },
    { label: "More", icon: MoreHorizontal },
    { label: "Sales", icon: Wallet },
  ];

  function handleSignOut() {
    setMobileSidebarOpen(false);
    clearSession();
    router.replace("/");
  }

  function handleToggleSidebarProduct(productId) {
    setSidebarSelectedProducts((current) => {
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

  return (
    <main className={styles.page}>
      <div className={styles.layout}>
        <aside className={`${styles.sidebar} ${mobileSidebarOpen ? styles.sidebarOpen : ""}`}>
          <div className={styles.sidebarTop}>
            <div className={styles.sidebarHeaderRow}>
              <div className={styles.sidebarBrand}>
                <img
                  src={avatarSrc}
                  alt={`${workspaceLabel} profile`}
                  className={styles.sidebarAvatar}
                  onError={() => setAvatarErrored(true)}
                />
                <p>{workspaceLabel}</p>
              </div>
              <button
                type="button"
                className={styles.sidebarCloseButton}
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close sidebar"
              >
                <X size={18} />
              </button>
            </div>

            <nav className={styles.sidebarNav} aria-label="Primary">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const isActive = item.path ? pathname === item.path : false;
                return (
                  <button
                    key={item.label}
                    type="button"
                    className={isActive ? styles.sidebarNavItemActive : styles.sidebarNavItem}
                    onClick={() => {
                      if (item.path) router.push(item.path);
                    }}
                  >
                    <Icon size={20} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className={styles.sidebarMetricWrap} ref={sidebarMetricRef}>
              <article className={styles.sidebarMetric}>
                <div className={styles.sidebarMetricIcon}>
                  <Users size={20} />
                </div>
                <div className={styles.sidebarMetricStack} role="status" aria-live="polite">
                  <strong>{allTimeLoading ? "..." : allTimeTotal.toLocaleString()}</strong>
                  <span>{allTimeYear}</span>
                  {allTimeError ? <small className={styles.sidebarMetricError}>{allTimeError}</small> : null}
                </div>
                <button
                  type="button"
                  className={styles.sidebarMetricToggle}
                  aria-label="Filter all-time products"
                  onClick={() => setSidebarProductPanelOpen((current) => !current)}
                >
                  <SlidersHorizontal size={15} />
                </button>
              </article>

              {sidebarProductPanelOpen ? (
                <div className={styles.sidebarProductPanel}>
                  <div className={styles.sidebarProductChips}>
                    {allowedProducts.length > 0 ? (
                      allowedProducts.map((product) => {
                        const isSelected = sidebarSelectedProductsSet.has(product.id);
                        return (
                          <button
                            key={`sidebar-${product.id}`}
                            type="button"
                            className={isSelected ? styles.filterChipSelected : styles.filterChip}
                            onClick={() => handleToggleSidebarProduct(product.id)}
                          >
                            <span aria-hidden className={styles.filterChipIcon}>
                              {isSelected ? <Check size={13} strokeWidth={3} /> : null}
                            </span>
                            {product.name}
                          </button>
                        );
                      })
                    ) : (
                      <p className={styles.sidebarProductPanelEmpty}>No products available.</p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <button type="button" className={styles.sidebarLogout} onClick={handleSignOut}>
            <LogOut size={20} />
            <span>Log out</span>
          </button>
        </aside>

        {mobileSidebarOpen ? (
          <button
            type="button"
            className={styles.sidebarBackdrop}
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close sidebar backdrop"
          />
        ) : null}

        <section className={styles.mainColumn}>
          <header className={styles.header}>
            <AppTopBar title={pageTitle} onOpenSidebar={() => setMobileSidebarOpen(true)} />
          </header>

          <section className={styles.shell}>{children}</section>
        </section>
      </div>
    </main>
  );
}
