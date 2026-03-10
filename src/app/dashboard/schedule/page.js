"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { getStoredSession } from "@/lib/auth";
import { createLegacyBooking, fetchScheduleProducts } from "@/lib/xano-bookings";
import { fetchMonthlyChangeV4 } from "@/lib/xano-reports";
import styles from "./page.module.css";

const SUPPLIER_OPTIONS = [
  "Sunset Boat Cruises",
  "Star Island Cruises",
  "Miami Skyline Cruises",
  "GetYourGuide",
  "Viator",
  "Groupon",
];
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getTodayDateInputValue() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toNonNegativeInt(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.trunc(parsed);
}

function parseDollarsToCents(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error("Due amount must be a valid non-negative number.");
  }
  return Math.round(parsed * 100);
}

function formatBookingDateTime(dateInput, timeLabel) {
  if (!dateInput || !timeLabel) return "";
  const [year, month, day] = dateInput.split("-").map((chunk) => Number(chunk));
  if (!year || !month || !day) return "";
  const localDate = new Date(year, month - 1, day);
  const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short" }).format(localDate);
  return `${monthLabel} ${day} ${year} ${timeLabel}`;
}

function parseDateInput(value) {
  if (!value || typeof value !== "string") return null;
  const [year, month, day] = value.split("-").map((part) => Number(part));
  if (!year || !month || !day) return null;
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

function toDateInputValue(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateLabel(value) {
  const date = parseDateInput(value);
  if (!date) return "Select date";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function generateInternalId() {
  const random = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `WEB-${random}`;
}

function normalizeProduct(product, index) {
  const variationId = Number(product?.id);
  if (!Number.isFinite(variationId)) return null;
  const name = product?.product_name || product?.short_name || `Product ${index + 1}`;
  const defaultSlots = Array.isArray(product?.timeslots)
    ? product.timeslots
        .map((slot) => {
          if (typeof slot === "string") return slot;
          const label = slot?.timeslot_name;
          return label == null ? "" : String(label).trim();
        })
        .filter(Boolean)
    : [];

  return {
    variationId,
    internalId: product?.internal_id ? String(product.internal_id) : "",
    companyId: product?.company ? String(product.company) : "",
    name,
    defaultSlots,
  };
}

function getProductKeys(product) {
  return [product?.internal_id, product?.products_variation_id, product?.id]
    .filter((value) => value != null && String(value).trim() !== "")
    .map((value) => String(value));
}

function getPreferredUserValue(user, keys) {
  if (!user || typeof user !== "object") return "";
  for (const key of keys) {
    const value = user[key];
    if (value == null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return "";
}

function getClosestSlotToNow(slots, dateInput) {
  if (!Array.isArray(slots) || slots.length === 0) return "";

  const [year, month, day] = (dateInput || "").split("-").map((chunk) => Number(chunk));
  const targetDate = year && month && day ? new Date(year, month - 1, day) : new Date();
  const now = new Date();

  const slotDates = slots
    .map((slot) => {
      const match = String(slot).trim().match(/^(\d{1,2}):(\d{2})\s?(AM|PM)$/i);
      if (!match) return null;
      let hours = Number(match[1]);
      const minutes = Number(match[2]);
      const meridiem = match[3].toUpperCase();
      if (meridiem === "PM" && hours !== 12) hours += 12;
      if (meridiem === "AM" && hours === 12) hours = 0;

      const date = new Date(targetDate);
      date.setHours(hours, minutes, 0, 0);
      return { slot, time: date.getTime() };
    })
    .filter(Boolean);

  if (slotDates.length === 0) return slots[0] || "";

  const nowTime =
    targetDate.getFullYear() === now.getFullYear() &&
    targetDate.getMonth() === now.getMonth() &&
    targetDate.getDate() === now.getDate()
      ? now.getTime()
      : new Date(targetDate.setHours(0, 0, 0, 0)).getTime();

  const upcoming = slotDates.find((entry) => entry.time >= nowTime);
  return (upcoming || slotDates[0]).slot;
}

export default function SchedulePage() {
  const router = useRouter();
  const session = useMemo(() => getStoredSession(), []);
  const userCompany = useMemo(
    () => getPreferredUserValue(session?.user, ["company", "company_id", "company_unique_id"]),
    [session?.user]
  );
  const userKiosk = useMemo(
    () => getPreferredUserValue(session?.user, ["kiosk", "kiosk_id", "kioskId"]),
    [session?.user]
  );
  const userUniqueId = useMemo(
    () => getPreferredUserValue(session?.user, ["unique_id", "user_unique_id"]),
    [session?.user]
  );

  const [products, setProducts] = useState([]);
  const [slots, setSlots] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [submitState, setSubmitState] = useState("idle");
  const [submitMessage, setSubmitMessage] = useState("");
  const [showNoteField, setShowNoteField] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const selected = parseDateInput(getTodayDateInputValue()) || new Date();
    return new Date(selected.getFullYear(), selected.getMonth(), 1);
  });
  const calendarRef = useRef(null);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    adult: "",
    child: "",
    infant: "",
    phone: "",
    email: "",
    productVariationId: "",
    supplier: "Miami Skyline Cruises",
    checked: false,
    date: getTodayDateInputValue(),
    time: "",
    dueAmount: "",
    note: "",
    bookingChannel: "schedule-tab",
    bookingReference: "",
    internalId: "",
  });

  useEffect(() => {
    if (submitState !== "success" || !submitMessage) return undefined;
    const dismissTimer = window.setTimeout(() => {
      setSubmitMessage("");
      setSubmitState("idle");
    }, 3200);

    return () => {
      window.clearTimeout(dismissTimer);
    };
  }, [submitMessage, submitState]);

  useEffect(() => {
    if (!session?.token) {
      router.replace("/");
    }
  }, [router, session]);

  useEffect(() => {
    if (!calendarOpen) return undefined;

    function handlePointerDown(event) {
      if (!calendarRef.current) return;
      if (!calendarRef.current.contains(event.target)) {
        setCalendarOpen(false);
      }
    }

    function handleEsc(event) {
      if (event.key === "Escape") {
        setCalendarOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [calendarOpen]);

  useEffect(() => {
    if (!session?.token) return undefined;
    let cancelled = false;
    setProductsLoading(true);
    setSubmitMessage("");
    setSubmitState("idle");

    Promise.all([
      fetchScheduleProducts({ token: session.token }),
      fetchMonthlyChangeV4({
        token: session.token,
        date: getTodayDateInputValue(),
      }),
    ])
      .then(([items, analytics]) => {
        if (cancelled) return;

        const allowedSet = new Set(
          Array.isArray(analytics?.products)
            ? analytics.products.flatMap((product) => getProductKeys(product))
            : []
        );
        const normalized = items.map(normalizeProduct).filter(Boolean);
        const filtered =
          allowedSet.size === 0
            ? normalized
            : normalized.filter(
                (product) =>
                  allowedSet.has(String(product.variationId)) || allowedSet.has(product.internalId)
              );
        const visibleProducts = filtered;

        setProducts(visibleProducts);

        if (allowedSet.size > 0 && visibleProducts.length === 0) {
          setSubmitState("error");
          setSubmitMessage("No allowed products are available for this user.");
        }

        setForm((current) => {
          if (visibleProducts.length === 0) {
            if (!current.productVariationId && !current.time) return current;
            return {
              ...current,
              productVariationId: "",
              time: "",
            };
          }

          const hasCurrent = visibleProducts.some(
            (product) => String(product.variationId) === current.productVariationId
          );
          if (hasCurrent) return current;

          return {
            ...current,
            productVariationId: String(visibleProducts[0].variationId),
            supplier: current.supplier || visibleProducts[0].name,
          };
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setSubmitState("error");
        setSubmitMessage(error?.message || "Failed to load schedule products.");
      })
      .finally(() => {
        if (!cancelled) {
          setProductsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session?.token]);

  const selectedProduct = useMemo(() => {
    return products.find((item) => String(item.variationId) === form.productVariationId) || null;
  }, [form.productVariationId, products]);

  const draftPaxs =
    toNonNegativeInt(form.adult) + toNonNegativeInt(form.child) + toNonNegativeInt(form.infant);
  const canSubmitBooking = form.firstName.trim().length > 0 && draftPaxs > 0;
  const showToast =
    Boolean(submitMessage) && (submitState === "success" || submitState === "error");
  const toastTone =
    submitState === "success"
      ? {
          border: "1px solid #86efac",
          background: "#f0fdf4",
          color: "#166534",
        }
      : {
          border: "1px solid #fecaca",
          background: "#fef2f2",
          color: "#b91c1c",
        };
  const toastStyle = {
    position: "fixed",
    left: "50%",
    bottom: "18px",
    transform: "translateX(-50%)",
    zIndex: 90,
    width: "min(520px, calc(100vw - 24px))",
    borderRadius: "12px",
    padding: "10px 12px",
    boxShadow: "0 14px 32px rgba(15, 23, 42, 0.2)",
    fontSize: "0.9rem",
    fontWeight: 600,
    lineHeight: 1.35,
    pointerEvents: "none",
    ...toastTone,
  };

  const selectedDateObj = useMemo(() => parseDateInput(form.date), [form.date]);
  const todayValue = useMemo(() => getTodayDateInputValue(), []);

  const calendarDays = useMemo(() => {
    const monthStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const startOffset = monthStart.getDay();
    const startDate = new Date(monthStart);
    startDate.setDate(monthStart.getDate() - startOffset);

    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + index);
      const dateValue = toDateInputValue(date);
      return {
        key: dateValue,
        value: dateValue,
        day: date.getDate(),
        inMonth: date.getMonth() === calendarMonth.getMonth(),
        isToday: dateValue === todayValue,
        isSelected: dateValue === form.date,
      };
    });
  }, [calendarMonth, form.date, todayValue]);

  useEffect(() => {
    if (!selectedProduct) {
      setSlots([]);
      return undefined;
    }

    const nextSlots = selectedProduct.defaultSlots;
    setSlots(nextSlots);
    setForm((current) => {
      const nextTime = nextSlots.includes(current.time)
        ? current.time
        : getClosestSlotToNow(nextSlots, current.date);
      if (nextTime === current.time) return current;
      return { ...current, time: nextTime };
    });

    return undefined;
  }, [selectedProduct]);

  useEffect(() => {
    if (!selectedDateObj) return;
    if (
      calendarMonth.getFullYear() === selectedDateObj.getFullYear() &&
      calendarMonth.getMonth() === selectedDateObj.getMonth()
    ) {
      return;
    }
    setCalendarMonth(new Date(selectedDateObj.getFullYear(), selectedDateObj.getMonth(), 1));
  }, [calendarMonth, selectedDateObj]);

  if (!session?.token) return null;

  function handleFieldChange(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handlePhoneChange(rawValue) {
    handleFieldChange("phone", String(rawValue || "").replace(/\D/g, ""));
  }

  function handlePaxChange(field, rawValue) {
    const normalized = String(rawValue || "").replace(/\D/g, "").slice(0, 2);
    handleFieldChange(field, normalized);
  }

  function handlePickDate(dateValue) {
    handleFieldChange("date", dateValue);
    setCalendarOpen(false);
  }

  function goToPreviousMonth() {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1));
  }

  function goToNextMonth() {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitState("idle");
    setSubmitMessage("");

    if (!selectedProduct) {
      setSubmitState("error");
      setSubmitMessage("Select a product before submitting.");
      return;
    }

    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    if (!firstName) {
      setSubmitState("error");
      setSubmitMessage("First name is required.");
      return;
    }

    if (!form.date || !form.time) {
      setSubmitState("error");
      setSubmitMessage("Select both date and time.");
      return;
    }

    const adult = toNonNegativeInt(form.adult);
    const child = toNonNegativeInt(form.child);
    const infant = toNonNegativeInt(form.infant);
    const paxs = adult + child + infant;

    if (paxs <= 0) {
      setSubmitState("error");
      setSubmitMessage("At least one passenger is required.");
      return;
    }

    const dateTime = formatBookingDateTime(form.date, form.time);
    if (!dateTime) {
      setSubmitState("error");
      setSubmitMessage("Invalid date/time format.");
      return;
    }

    let priceCents = null;
    try {
      priceCents = parseDollarsToCents(form.dueAmount);
    } catch (error) {
      setSubmitState("error");
      setSubmitMessage(error.message);
      return;
    }

    const bookingChannel = "Manual";
    const internalId = form.internalId.trim() || generateInternalId();
    const bookingReference = generateInternalId();
    const customerName = [firstName, lastName].filter(Boolean).join(" ").trim();
    const supplier = form.supplier.trim() || selectedProduct.name;

    const payload = {
      Fname: firstName,
      Lname: lastName || null,
      adult,
      child,
      infant,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      customer_name: customerName,
      paxs,
      checked: form.checked,
      date_time: dateTime,
      company: selectedProduct.companyId || userCompany || "",
      product: selectedProduct.internalId,
      products_variation_id: selectedProduct.variationId,
      product_var: selectedProduct.name,
      supplier,
      kiosk: userKiosk || "",
      unique_id: userUniqueId || "",
      note: form.note.trim(),
      internal_id: internalId,
      booking_channel: bookingChannel,
      booking_reference: bookingReference,
      status: "confirmed",
      price: priceCents,
      payment_status: priceCents && priceCents > 0 ? "pending" : null,
      payment_qr: null,
    };

    setSubmitState("loading");
    try {
      const response = await createLegacyBooking({
        token: session.token,
        payload,
      });
      setSubmitState("success");
      setSubmitMessage(
        `Booking created successfully (ID ${response?.bookingConfirmation_id || response?.id || "created"}).`
      );
      setForm((current) => ({
        ...current,
        firstName: "",
        lastName: "",
        adult: "",
        child: "",
        infant: "",
        phone: "",
        email: "",
        note: "",
        dueAmount: "",
        bookingReference: "",
        internalId: "",
        checked: false,
      }));
      setShowNoteField(false);
    } catch (error) {
      setSubmitState("error");
      setSubmitMessage(error?.message || "Failed to create booking.");
    }
  }

  return (
    <section className={styles.scheduleShell}>
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.grid}>
          <section className={styles.leftColumn}>
            <section className={styles.formSection}>
              <header className={styles.sectionHeader}>
                <h3>Guest details</h3>
                <p>Name, party size, and contact info</p>
              </header>

              <div className={styles.twoCol}>
                <label className={styles.field}>
                  <span>First name</span>
                  <input
                    type="text"
                    value={form.firstName}
                    onChange={(event) => handleFieldChange("firstName", event.target.value)}
                    required
                  />
                </label>

                <label className={styles.field}>
                  <span>Last name (optional)</span>
                  <input
                    type="text"
                    value={form.lastName}
                    onChange={(event) => handleFieldChange("lastName", event.target.value)}
                  />
                </label>
              </div>

              <div className={`${styles.threeCol} ${styles.paxRow}`}>
                <label className={`${styles.field} ${styles.paxField}`}>
                  <span>Adult</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="0"
                    value={form.adult}
                    onChange={(event) => handlePaxChange("adult", event.target.value)}
                  />
                </label>
                <label className={`${styles.field} ${styles.paxField}`}>
                  <span>Child</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="0"
                    value={form.child}
                    onChange={(event) => handlePaxChange("child", event.target.value)}
                  />
                </label>
                <label className={`${styles.field} ${styles.paxField}`}>
                  <span>Infant</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="0"
                    value={form.infant}
                    onChange={(event) => handlePaxChange("infant", event.target.value)}
                  />
                </label>
              </div>

              <div className={styles.twoCol}>
                <label className={styles.field}>
                  <span>Phone (optional)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={form.phone}
                    onChange={(event) => handlePhoneChange(event.target.value)}
                  />
                </label>

                <label className={styles.field}>
                  <span>Email (optional)</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => handleFieldChange("email", event.target.value)}
                  />
                </label>
              </div>
            </section>

            <section className={styles.formSection}>
              <header className={styles.sectionHeaderRow}>
                <div className={styles.sectionHeader}>
                  <h3>Schedule</h3>
                  <p>Product, date, and departure time</p>
                </div>

                <label className={styles.checkToggle}>
                  <input
                    type="checkbox"
                    checked={form.checked}
                    onChange={(event) => handleFieldChange("checked", event.target.checked)}
                  />
                  <span className={styles.checkToggleTrack} aria-hidden />
                  <span className={styles.checkToggleText}>Check in now</span>
                </label>
              </header>

              <label className={styles.field}>
                <span>Product</span>
                <select
                  value={form.productVariationId}
                  onChange={(event) => handleFieldChange("productVariationId", event.target.value)}
                  disabled={productsLoading || products.length === 0}
                >
                  {products.length === 0 ? <option value="">No products available</option> : null}
                  {products.map((product) => (
                    <option key={product.variationId} value={product.variationId}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className={`${styles.twoCol} ${styles.dateTimeRow}`}>
                <div className={styles.datePickerField} ref={calendarRef}>
                  <span>Date</span>
                  <button
                    type="button"
                    className={styles.dateTrigger}
                    onClick={() => setCalendarOpen((current) => !current)}
                    aria-haspopup="dialog"
                    aria-expanded={calendarOpen}
                  >
                    <Calendar size={15} />
                    <span>{formatDateLabel(form.date)}</span>
                  </button>

                  {calendarOpen ? (
                    <section className={styles.calendarPopover} role="dialog" aria-label="Date picker">
                      <header className={styles.calendarHeader}>
                        <button
                          type="button"
                          className={styles.calendarNav}
                          onClick={goToPreviousMonth}
                          aria-label="Previous month"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <strong className={styles.calendarTitle}>
                          {new Intl.DateTimeFormat("en-US", {
                            month: "long",
                            year: "numeric",
                          }).format(calendarMonth)}
                        </strong>
                        <button
                          type="button"
                          className={styles.calendarNav}
                          onClick={goToNextMonth}
                          aria-label="Next month"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </header>

                      <div className={styles.calendarWeekdays}>
                        {WEEKDAY_LABELS.map((label) => (
                          <span key={label}>{label}</span>
                        ))}
                      </div>

                      <div className={styles.calendarGrid}>
                        {calendarDays.map((day) => (
                          <button
                            key={day.key}
                            type="button"
                            className={[
                              styles.calendarDay,
                              day.inMonth ? "" : styles.calendarDayMuted,
                              day.isToday ? styles.calendarDayToday : "",
                              day.isSelected ? styles.calendarDaySelected : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={() => handlePickDate(day.value)}
                          >
                            {day.day}
                          </button>
                        ))}
                      </div>

                      <footer className={styles.calendarFooter}>
                        <button
                          type="button"
                          className={styles.calendarFooterButton}
                          onClick={() => handlePickDate(todayValue)}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          className={styles.calendarFooterButton}
                          onClick={() => setCalendarOpen(false)}
                        >
                          Close
                        </button>
                      </footer>
                    </section>
                  ) : null}
                </div>
                <label className={styles.field}>
                  <span>Time</span>
                  <select
                    value={form.time}
                    onChange={(event) => handleFieldChange("time", event.target.value)}
                    disabled={slots.length === 0}
                  >
                    {slots.length === 0 ? <option value="">No times available</option> : null}
                    {slots.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
          </section>

          <aside className={styles.rightColumn}>
            <h2>Supplier</h2>

            <div className={styles.chipWrap}>
              {SUPPLIER_OPTIONS.map((supplier) => {
                const selected = form.supplier === supplier;
                return (
                  <button
                    key={supplier}
                    type="button"
                    className={selected ? styles.chipSelected : styles.chip}
                    onClick={() => handleFieldChange("supplier", supplier)}
                  >
                    {supplier}
                  </button>
                );
              })}
            </div>

            <label className={styles.field}>
              <span>Supplier (custom)</span>
              <input
                type="text"
                value={form.supplier}
                onChange={(event) => handleFieldChange("supplier", event.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span>Due amount (optional, USD)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={form.dueAmount}
                onChange={(event) => handleFieldChange("dueAmount", event.target.value)}
              />
            </label>
          </aside>
        </div>

        {!showNoteField ? (
          <button
            type="button"
            className={styles.noteToggleButton}
            onClick={() => setShowNoteField(true)}
          >
            Add note (optional)
          </button>
        ) : (
          <div className={styles.noteSection}>
            <div className={styles.noteHeader}>
              <span>Note (optional)</span>
              <button
                type="button"
                className={styles.noteHideButton}
                onClick={() => setShowNoteField(false)}
              >
                Hide
              </button>
            </div>
            <label className={`${styles.field} ${styles.noteField}`}>
              <textarea
                value={form.note}
                onChange={(event) => handleFieldChange("note", event.target.value)}
                placeholder="Type here..."
                rows={6}
              />
            </label>
          </div>
        )}

        <div className={styles.submitRow}>
          <button
            type="submit"
            className={styles.submitButton}
            disabled={submitState === "loading" || !canSubmitBooking}
          >
            {submitState === "loading" ? "Adding booking..." : "Add booking"}
          </button>
        </div>
      </form>

      {showToast ? (
        <aside
          className={`${styles.toast} ${
            submitState === "success" ? styles.toastSuccess : styles.toastError
          }`}
          style={toastStyle}
          role={submitState === "error" ? "alert" : "status"}
          aria-live={submitState === "error" ? "assertive" : "polite"}
        >
          {submitMessage}
        </aside>
      ) : null}
    </section>
  );
}
