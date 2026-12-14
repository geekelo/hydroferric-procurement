# Hydroferric Procurement

Front-end requisition demo (Vite + React) with an optional Rails API backend.

## Front end

```bash
npm install
npm run dev
```

Without `VITE_API_URL`, the app keeps the previous localStorage workspace.

## Rails API

```bash
npm run api:setup   # bundle-local gems already installed under api/vendor/bundle after first setup
npm run api         # http://127.0.0.1:3001
```

`.env.development` sets `VITE_API_URL=http://127.0.0.1:3001`, so `npm run dev` talks to Rails.

Domain actions are executed by the shared JS reducer via `scripts/apply-action.mjs`, so privilege and workflow rules stay in one place.

See [api/README.md](api/README.md) for endpoints.
