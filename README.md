# Primewillcall Frontend (Vercel)

New Next.js frontend for Primewillcall (PWC), starting with the login flow migrated to Xano API.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
cp .env.example .env.local
```

3. Run dev server:

```bash
npm run dev
```

## Login API

- Expected endpoint: `auth/login` (API `#1343`)
- Configure with `NEXT_PUBLIC_XANO_AUTH_LOGIN_URL`
- Request: `POST` JSON `{ email, password }`
- Response fields used:
  - `authToken`
  - `user`
  - `token_expiration`

## Dashboard Stats API

- Endpoint used by dashboard stats: `GET /analytics/report/totals_v3` (API `#1896`)
- Configure reports base with `NEXT_PUBLIC_XANO_REPORTS_API_BASE`
- This endpoint is auth-protected (`Bearer` token) and filters results by `user.products_variation_id`

## Dashboard Quick Analytics API

- Endpoint used by monthly quick analytics: `GET /analytics/monthly/monthly_change_v4` (API `#1897`)
- Auth-protected (`Bearer` token)
- Returns:
  - `data`: day-level monthly totals (`total_pax`, `checked_in_pax`)
  - `products`: allowed products for the logged-in user
- Optional query params:
  - `date`
  - repeated `product[]` filters

## Search API

- Endpoint used by top-bar search popup: `GET /search` (API `#1354`)
- API group: `Utilities` (canonical `uGgIluYI`)
- Configure base with `NEXT_PUBLIC_XANO_UTILITIES_API_BASE`
- Query param:
  - `query` (text)

### Dynamic topbar behavior

- Shared dashboard topbar integration guide: `docs/dashboard-topbar.md`
- Use `useDashboardTopbar` to inject page-specific controls and local-search behavior.

## Bookings Page API

- Endpoint used by dashboard bookings page: `GET /querry_all_v5` (API `#1903`)
- API group: `Bookings_legacy_fix` (canonical `2k2IsvEZ`)
- Configure base with `NEXT_PUBLIC_XANO_BOOKINGS_LIST_API_BASE`
- Query param:
  - `date` (`YYYY-MM-DD`, optional; defaults to current date range in backend logic)
  - repeated `product[]` (selected allowed product ids)

## Dashboard Realtime Updates (No Manual Refresh)

The dashboard now supports realtime refresh when bookings change.

Set these env vars in `.env.local`:

- `NEXT_PUBLIC_XANO_INSTANCE_BASE_URL` (example: `https://xmhi-aj9d-cnsb.n7.xano.io`)
- `NEXT_PUBLIC_XANO_REALTIME_CANONICAL` (from Xano workspace realtime settings)
- `NEXT_PUBLIC_XANO_REALTIME_CHANNEL` (channel name used by your insert-only trigger, default: `bookings_list/2`)
- `NEXT_PUBLIC_XANO_REALTIME_SIGNAL` (optional filter string; leave blank to refresh on every event in that channel)

Behavior:

- Dashboard subscribes to the configured realtime channel.
- On each realtime event/message in that channel (or matching signal if configured), it auto-refreshes:
  - `totals_v3`
  - `monthly_change_v4`
- Refresh is debounced to avoid flooding calls on burst updates.
