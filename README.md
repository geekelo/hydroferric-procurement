# Hydroferric Procurement

Front-end requisition app (Vite + React).

## Front end

```bash
npm install
npm run dev
```

Without `VITE_API_URL`, the app uses a localStorage workspace.

## Backend

The Rails API is a **separate project**:

`/Users/apple/Projects/geekelo/hydroferric-procurement-api`

```bash
cd ../hydroferric-procurement-api
bundle install
bin/rails db:prepare db:seed
bin/rails server -p 3001 -b 127.0.0.1
```

Point the front end at it with `.env.development`:

```
VITE_API_URL=http://127.0.0.1:3001
```
