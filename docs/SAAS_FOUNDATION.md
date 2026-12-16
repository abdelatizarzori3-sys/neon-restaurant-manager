# SaaS foundation (in progress)

This branch introduces the first persistence and account primitives. It does not yet make the existing dashboard a complete multi-tenant SaaS application.

## Database

- Drizzle schema: `lib/db/src/schema/restaurant.ts`
- SQL migration: `lib/db/drizzle/0001_saas_foundation.sql`
- Tables: users, restaurants, memberships, sessions, menu items, orders, order items, inventory items, expenses, and audit logs.

Set `DATABASE_URL` to a PostgreSQL connection string before starting the API or applying the migration. Apply the SQL migration once to the target database using your normal migration/release process. Do not use `push-force` against production.

## Authentication API

All routes are under `/api`:

- `POST /auth/register`: `{ fullName, email, password, restaurantName }`; password must be at least 10 characters. Creates an owner and restaurant, then returns a bearer token.
- `POST /auth/login`: `{ email, password }`; returns a bearer token.
- `GET /auth/me`: requires `Authorization: Bearer <token>`; returns the user and their restaurant memberships.
- `POST /auth/logout`: revokes the supplied bearer token.

Passwords are stored as salted scrypt hashes. Only a SHA-256 digest of the session token is stored in the database. Sessions expire after 30 days.

## CORS

Set `CORS_ORIGINS` to a comma-separated allowlist of exact frontend origins in production, for example `https://app.example.com`. Production intentionally has no permissive default origin. Requests without an Origin header (such as server-to-server health checks) are allowed.

## Required environment

- `PORT`
- `DATABASE_URL`
- `CORS_ORIGINS` (required for browser access in production)
- `OPENAI_API_KEY` (only for menu-photo extraction)
- `OPENAI_MENU_MODEL` (optional; defaults to `gpt-5.4-mini`)

## Important remaining work

The existing React dashboard still reads and writes browser localStorage. It has not yet been migrated to these authenticated APIs. Menu, order, inventory, and expense CRUD API routes, tenant-scoped authorization middleware, subscription/billing enforcement, email verification/password reset, durable distributed rate limiting, audit-event writes, automated tests, and deployment verification remain required before production SaaS use.

The in-memory image import throttle is per client IP within one API process. It is only a temporary abuse guard, not a distributed quota or a billing limit.
