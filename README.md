# BIRQ GEBEYA

![BIRQ GEBEYA](/logo.svg)

**BIRQ GEBEYA** is a mobile-first marketplace interface for discovering and listing social-media channels, with order-linked payment review and handover records.

## Platform catalogue

The marketplace currently supports **Facebook, Telegram, TikTok, and YouTube**. Other platforms are not offered in the listing form or marketplace filters.

## Main features

- Public marketplace browsing with search, category and platform filters, sorting, listing details, and saved listings.
- Seller dashboard and a three-step listing submission flow for channel information, audience/proof, and price/approval.
- Listing review, order tracking, payment-proof submission, admin verification, dispute records, notifications, and account settings.
- Responsive mobile navigation with five primary destinations.
- A short branded BIRQ GEBEYA startup loader on the first app opening.

## Payment flow

Payments are attached to a specific order. Buyers do not need a separate wallet top-up to place an order. Payment evidence is reviewed by the authorized administrator before the order proceeds. The configured marketplace fee is 25% and the seller share is 75%, subject to order review and completion. The current workflow uses manual payment verification; it does not claim automated bank settlement.

## Responsible listings

Only list a channel that you own or are explicitly authorized to transfer. Sellers and buyers must follow the relevant platform's current rules and complete any permitted handover process using the platform's official tools. Never share account passwords in support chat. BIRQ GEBEYA support will not ask users to send passwords in chat.

## Technology

- React 19, TypeScript, Vite, and Tailwind CSS.
- Express API endpoints deployed as Vercel serverless functions.
- PostgreSQL persistence through a Supabase-hosted PostgreSQL database.
- Server-side password hashing and JWT-protected API routes.

## Local development

Prerequisite: Node.js 22.x.

```bash
npm install --include=dev
cp .env.example .env
npm run dev
```

Create a frontend production build:

```bash
npm run build
npm run lint
```

## Deployment configuration

Deploy the GitHub repository `akdevelop8-svg/ETHIO-ONLINE-MARKETING4` to Vercel from the repository root. The checked-in `vercel.json` configures the Vite output and API function schema inclusion.

Configure server-only Vercel environment variables:

- `DATABASE_URL`: the PostgreSQL Transaction Pooler connection URI from the correct BIRQ GEBEYA Supabase project.
- `JWT_SECRET`: a unique random secret of at least 32 characters.
- `BIRQ_ADMIN_PASSWORD`: the private administrator password. For backward compatibility, the server also accepts the existing `ADMIN_PASSWORD` key when `BIRQ_ADMIN_PASSWORD` is absent.
- `BIRQ_ADMIN_USERNAME`: defaults to `@BIRQ_GEBEYA`.
- `BIRQ_ADMIN_EMAIL`: defaults to `admin@birqgebeya.local`.
- `REQUIRE_POSTGRES=true` and `NODE_ENV=production`.
- `GEMINI_API_KEY` is optional and must remain server-side.

Never put database credentials, administrator passwords, JWT secrets, or AI provider keys in `VITE_*` variables or commit them to GitHub. Do not copy a database connection URI from another project. Confirm the Supabase project identity before applying the schema.

The API initializes the schema in `src/db/schema.sql`. Back up any existing production database before applying schema changes. The schema supports a server-side `backend_storage` persistence adapter. The current Vercel-compatible adapter serializes storage-backed requests through a database lock and is intended for an early-stage workload, not high-volume traffic.

## Health checks

After deployment:

- `/api/health` should report `status: ok`.
- `/api/health/db` should report `status: connected`.

Then test registration, sign-in, listing submission, moderation, order creation, payment-proof review, notifications, and account navigation with test data only.

## Commission and operations

The configured platform fee is 25%; the seller share is 75%. Payment proof must be manually checked by an authorized administrator. An uploaded receipt alone is not payment confirmation. The official support handle is `@BIRQ_GEBEYA`.

---

© BIRQ GEBEYA · Built by AK DEVELOP ™
