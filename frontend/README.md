# EVENZA frontend

Responsive React 19 + TypeScript app with a dark charcoal interface and EVENZA red accents. It uses Vite, the Fetch API and a small QR renderer; all dependencies are free/open source and run locally.

## Run

```powershell
npm install
npm run dev
```

The development server defaults to `http://localhost:5173`. The API defaults to `http://localhost:3000/api/v1`; override it with `VITE_API_URL` in a frontend `.env` file. Set backend `FRONTEND_ORIGIN` to the exact frontend origin so credentialed refresh-cookie requests pass CORS.

For a production bundle:

```powershell
npm run typecheck
npm run build
npm run preview
```

## Customer flow

- Register/sign in, restore sessions using the HTTP-only refresh cookie, edit profile and change/reset passwords.
- Search published events and filter by language; view event details and scheduled shows.
- Choose seats from a map that refreshes availability every five seconds, request an expiring hold, and create a booking with idempotency keys.
- Run the local simulated payment success or failure flow. Success displays signed ticket QR codes. Review booking and ticket history or cancel an eligible booking.

No card number, expiry date, CVV or bank details are collected. No payment provider is contacted. The backend returns an opaque signed QR payload; the browser renders it as a QR image with `qrcode`.

## Admin flow

Admin accounts see a dashboard for booking counts, daily trends and simulated net revenue, customer search/status controls, ticket verification, booking cancellation, and catalog API tools for categories, events, cities, venues, halls, rows, seats and shows. Catalog tools call backend validation and authorization. For ticket admission, the current admin screen accepts a scanned/copied QR payload as text; camera-based scanning is not included. Admin access is determined by the authenticated account returned by the backend, not a client-side role claim.

## Remaining limitations

The app needs the backend API and migrated PostgreSQL database. Email delivery is not configured, so local password reset relies on the development token response. Media upload/serving, offline mode and service-worker caching are not implemented. Real PostgreSQL integration, responsive-browser review, accessibility review and production performance testing remain to be performed.
