# Dashboard Topbar Integration

The top search bar is shared by all dashboard routes and rendered by `src/components/app-topbar.js`.

To make it dynamic per page, use `useDashboardTopbar` from `src/lib/dashboard-topbar-store.js` inside your page component.

## Default behavior

- Without page registration, the topbar runs the global booking search popup (`GET /search`).
- The title still comes from `src/app/dashboard/layout.js`.
- Page controls are empty.

## Page-level override

Use this pattern:

```jsx
import { useMemo, useState } from "react";
import { useDashboardTopbar } from "@/lib/dashboard-topbar-store";

const [query, setQuery] = useState("");

const controls = useMemo(() => <div>{/* filters/toggles for this page */}</div>, []);

useDashboardTopbar(
  useMemo(
    () => ({
      search: {
        mode: "local",
        value: query,
        onChange: setQuery,
        placeholder: "Search this page...",
        ariaLabel: "Search page data",
      },
      inlineControls: <div>{/* compact controls inside top bar row */}</div>,
      inlineControlsLabel: "Page quick filters",
      controls,
      controlsLabel: "Optional row below top bar",
    }),
    [controls, query]
  )
);
```

## `search` options

- `mode`: `"remote"` (default popup search) or `"local"` (controlled by page state).
- `value`: current local query string for `mode: "local"`.
- `onChange`: callback to update local query.
- `onSubmit`: optional callback on enter/submit.
- `placeholder`: input placeholder text.
- `ariaLabel`: accessible input label.
- `disabled`: disables the input (useful for privacy mode).
- `popupEnabled`: optional; defaults `true` for remote mode and `false` for local mode.
- `minLength`: minimum chars before remote search request.
- `emptyText`: popup helper text for empty query.

## Control slots

- `inlineControls`: rendered inside the top bar row (same line as search input).
- `inlineControlsLabel`: accessibility label for inline controls.
- `controls`: optional second row rendered below the title.
- `controlsLabel`: accessibility label for second-row controls.

## Current route examples

- `src/app/dashboard/bookings/page.js`:
  - local topbar search filters booking rows.
  - privacy/date/product controls are injected into topbar.
- `src/app/dashboard/page.js`:
  - date, refresh, and product-filter controls are injected inline into topbar.
- `src/app/dashboard/analytics/page.js`:
  - local topbar search filters active-tab data.
  - tab-specific filters (product/source/date) are injected inline into topbar.
