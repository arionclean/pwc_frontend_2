"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

const DEFAULT_SEARCH = Object.freeze({
  mode: "remote",
  placeholder: "Search bookings, customer, reference...",
  ariaLabel: "Search bookings",
  popupEnabled: true,
  minLength: 2,
  emptyText: "Type a booking reference, customer, product, or internal ID.",
  disabled: false,
});

export const DEFAULT_DASHBOARD_TOPBAR_CONFIG = Object.freeze({
  search: DEFAULT_SEARCH,
  inlineControls: null,
  inlineControlsLabel: "",
  controls: null,
  controlsLabel: "",
});

let topbarConfig = DEFAULT_DASHBOARD_TOPBAR_CONFIG;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener());
}

function normalizeConfig(input) {
  const config = input && typeof input === "object" ? input : {};
  const searchInput = config.search && typeof config.search === "object" ? config.search : {};

  return {
    ...DEFAULT_DASHBOARD_TOPBAR_CONFIG,
    ...config,
    search: {
      ...DEFAULT_SEARCH,
      ...searchInput,
    },
  };
}

function subscribe(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return topbarConfig;
}

export function useDashboardTopbarConfig() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function setDashboardTopbarConfig(ownerId, config) {
  topbarConfig = {
    ...normalizeConfig(config),
    __ownerId: ownerId,
  };
  emit();
}

export function clearDashboardTopbarConfig(ownerId) {
  if (topbarConfig.__ownerId && topbarConfig.__ownerId !== ownerId) return;
  topbarConfig = DEFAULT_DASHBOARD_TOPBAR_CONFIG;
  emit();
}

export function useDashboardTopbar(config) {
  const ownerIdRef = useRef("");
  if (!ownerIdRef.current) {
    ownerIdRef.current = `dashboard-topbar-${Math.random().toString(36).slice(2, 10)}`;
  }

  useEffect(() => {
    setDashboardTopbarConfig(ownerIdRef.current, config);
    return () => {
      clearDashboardTopbarConfig(ownerIdRef.current);
    };
  }, [config]);
}
