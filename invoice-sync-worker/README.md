# Invoice Sync Worker

Background service for automatic expense invoice collection from Gmail and monthly invoice export manifests.

## Features

- Gmail OAuth connect (`/auth/gmail/start`, `/auth/gmail/callback`)
- Period sync (`POST /sync/run?period=YYYY-MM`)
- Manifest read (`GET /invoices/manifest?period=YYYY-MM`)
- ZIP export (`GET /invoices/export.zip?period=YYYY-MM`)
- No Supabase DB schema changes required

## Setup

1. Copy `.env.example` to `.env`
2. Fill Supabase + Google OAuth variables
3. Ensure Supabase Storage bucket exists: `expense-invoices` (private)
4. Install dependencies:

```bash
npm install
```

5. Start worker:

```bash
npm run dev
```

## Storage layout

- `invoices/{YYYY}/{MM}/{transactionId}/...pdf`
- `unmatched/{YYYY}/{MM}/...pdf`
- `manifests/{YYYY-MM}.json`
- `manifests/{YYYY-MM}_missing.csv`
- `system/gmail_tokens.json`
