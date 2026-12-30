<p align="center">
  <a href="https://book-it.ge"><img src="apps/marketing/src/assets/og/og-en.png" alt="Book-it: your service gets booked while you work" width="720"></a>
</p>

<h1 align="center">Book-it</h1>

<p align="center">
  Online booking for service businesses: a booking site in their own colors, one calendar for the whole team, and confirmations by text.<br>
  <strong><a href="https://book-it.ge/en/">book-it.ge</a></strong> · in Georgian, English and Russian
</p>

---

Book-it is a multi-tenant SaaS for businesses that work by appointment: beauty salons, barbers,
nail and lash studios, car washes, clinics. Every business gets its own booking site on a subdomain,
and a back office (the CMS) for its team. Customers book in about a minute, with no app and no
password: they pick services, a person and a time, and confirm with a code sent to their phone.

It is live at **[book-it.ge](https://book-it.ge/en/)**, built for the Georgian market: Georgian
first, prices in lari, SMS through a Georgian gateway, card payments through a Georgian bank. I
designed and built all of it: product, design, the API, three frontends and the infrastructure.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="apps/marketing/src/assets/screens/cms-bookings-en-light.png" alt="The CMS bookings page: the day's appointments with times, customers, services and prices"></td>
    <td width="50%"><img src="apps/marketing/src/assets/screens/cms-hours-en-light.png" alt="The CMS hours page: weekly opening hours and time off"></td>
  </tr>
  <tr>
    <td align="center"><sub>The CMS: every booking of the day, across professionals and branches</sub></td>
    <td align="center"><sub>Opening hours per business or per person, with time off</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%"><img src="apps/marketing/src/assets/screens/site-home-en.png" alt="A business's booking site on a phone: its name, description and a Book button"></td>
    <td width="25%"><img src="apps/marketing/src/assets/screens/site-book-en.png" alt="The booking flow on a phone: services grouped into categories with prices and durations"></td>
    <td width="50%">
      <p><strong>The booking site</strong>, as a customer sees it on a phone. It takes the
      business's colors (any palette, with contrast checked), its title and description in each
      language it offers, and its own services, grouped and ordered the way the business sets them.</p>
      <p>Screenshots are real: they are taken from the running apps by a script, in light and dark
      and in every language, so the marketing site never shows a mock-up.</p>
    </td>
  </tr>
</table>

## What it does

**For customers** (the booking site)
- Book up to five services in one visit, each with a different professional if they like. The
  visit is planned as back-to-back segments with the shortest gaps.
- Start from what matters to them: a service, a person, or a time.
- "Anyone available" is assigned fairly, spreading the work across the team.
- Pick a branch, or have the professional come to them: home visits with travel time and an
  optional fee.
- Confirm by SMS code, then get a text with a link to view, move or cancel. Reminders go out
  before the visit and never during quiet hours.

**For businesses** (the CMS, an installable web app)
- A day, week and month view of every booking, per branch. Staff book walk-ins, move and cancel
  appointments, and mark visits done or missed.
- Services in categories, professionals, branches, opening hours, days off and time off. A guided
  setup takes a new business from an empty account to a working booking site.
- Owner and professional roles. A professional sees and manages only their own appointments and
  hours.
- Push notifications when a customer books, moves or cancels online, and a list of customers who
  tend to miss visits.
- Register a business yourself: name, email, password and an emailed code; 14 days free.
- Import existing bookings from a spreadsheet (.xlsx or CSV) when switching from another system — the platform admin for a business, or its owner in the CMS.
- Monthly plans paid by card, with a free trial; a saved card is charged automatically each month.
- An embeddable widget (plain TypeScript, plus React components) that puts the booking flow on a
  business's own website.

**For the platform**
- An admin page to onboard businesses, set plans and prices, see SMS usage and answer contact
  requests, behind a password and an authenticator app (TOTP with recovery codes).
- A static marketing site whose prices come from the same plans as billing, rebuilt automatically
  when a plan changes.

## Engineering highlights

- **Tenant isolation in the database, not just the code.** One Postgres database, with
  Row-Level Security on every tenant table. The API connects as a non-owner role, and each
  transaction sets the tenant from an AsyncLocalStorage context, so a query that forgets its
  `where tenantId` still can't see another business's data. Integration tests run as the real
  roles and check that cross-tenant reads and writes are refused.
- **No double bookings under concurrency.** Every booking write takes a transaction-scoped
  advisory lock on the business's day before it checks availability, so two requests arriving
  together can't both see a free slot. An integration test races real transactions to prove it.
  While a customer fills in their details, the chosen time is held for 10 minutes, so nobody
  else is offered it.
- **A real scheduling engine.** Availability is computed from opening hours, personal hours, time
  off, existing bookings, holds and travel time, in the business's own time zone. Multi-service
  visits are planned across professionals with a bounded gap between segments.
- **Billing without card data.** Payments go through Flitt's hosted page. The platform keeps only
  a card token and runs its own renewal schedule, so plan changes and retries stay in one place.
  Every callback is signature-checked, and payment results are applied idempotently whichever
  arrives first.
- **Security by default.** CMS sessions live in httpOnly cookies with CSRF protection. Logins
  lock out after repeated failures. Every public endpoint is rate-limited in Redis per business,
  address, account or phone. Links sent by text carry single-use, hashed tokens.
- **Privacy built in.** Account deletion has a 30-day undo, then erases the account while keeping
  its invoices. Customer details are anonymised after two years, and invoices deleted after six.
  The legal pages (privacy policies, DPA, terms, cookies) are published in all three languages.
- **Three languages throughout.** Every UI string exists in Georgian, English and Russian, and a
  missing translation is a type error. Booking sites use language-prefixed URLs. A local
  translation editor rewrites the catalogs in place, including TypeScript ones through the TS
  parser.
- **Tested.** About 90 unit-test files cover the booking rules, billing, notifications and
  security. Integration tests against a real Postgres cover RLS, concurrency, reminders, home
  visits, deletion and retention. Requirements carry ids (`R150`, `R260`, …) that link the spec,
  the code and the tests that pin each rule.

## Architecture

```mermaid
flowchart LR
  customer([Customer]) --> site["Booking sites<br/>Next.js · *.book-it.ge"]
  staff([Business team]) --> cms["CMS<br/>React + Vite, installable"]
  visitor([Visitor]) --> marketing["Marketing site<br/>Astro, static · book-it.ge"]
  site --> api["API<br/>NestJS + Fastify"]
  cms --> api
  marketing -. "plans at build time,<br/>contact form" .-> api
  api --> pg[("Postgres<br/>Row-Level Security")]
  api --> redis[("Redis<br/>tenants, holds, rate limits")]
  api --> ext["uBill SMS · Resend email<br/>Flitt payments · Web Push"]
```

| | |
|---|---|
| **API** | NestJS 10 on Fastify, Prisma 5, PostgreSQL 16, Redis. Schedulers for billing, reminders, account erasure and retention run inside the API. |
| **CMS** | React 18 + Vite, Tailwind CSS 4 + daisyUI 5, an installable PWA with Web Push. |
| **Booking sites** | Next.js 14 (App Router, server components), themed per business at request time. |
| **Marketing site** | Astro 5, fully static, almost no client JavaScript. |
| **Shared** | TypeScript (strict) everywhere, a typed API client and shared types, pnpm workspaces + Turborepo. |
| **Hosting** | Render (API), Vercel (frontends), Neon (Postgres) and Upstash (Redis) in the EU, Cloudflare in front. Sentry for errors. |

## Repository

```
apps/
  api/            NestJS + Fastify API: booking engine, billing, notifications, admin page
  cms/            React back office for owners and professionals
  public-site/    Next.js booking sites, one per business
  marketing/      Astro marketing site, legal pages included
  translations/   local editor for every language catalog (never deployed)
  widget-demo/    test bench for the embeddable widget (never deployed)
packages/
  shared-types/   the API contract, plus logic both frontends run
  api-client/     typed HTTP client
  widget/         embeddable booking widget, dependency-free
  widget-react/   React wrapper and integration guide
  config/         shared ESLint and TypeScript presets
```

The design documents are in the repo: [`system_design.md`](./system_design.md) for the
architecture, and [`Unified Requirements and Data Model.md`](./Unified%20Requirements%20and%20Data%20Model.md)
for every requirement and the data model.

## Running it locally

Needs Node 20 (`.nvmrc`), pnpm (`corepack enable`) and Docker.

```bash
pnpm setup                          # copy each app's .env.example to .env, install
docker compose up -d postgres redis
pnpm db:migrate                     # schema and RLS policies
pnpm db:seed                        # sample businesses
pnpm dev                            # API :3001 · CMS :5173 · booking sites :3000 · marketing :4321
```

Then sign in to the CMS at <http://localhost:5173> as `owner@salon.local` / `password123`,
and open that business's booking site at <http://salon.localhost:3000>. Without SMS keys, the confirmation code is shown on screen, and
emailed links are written to the API log.

| Command | |
|---|---|
| `pnpm test` | unit tests (no database or Redis needed) |
| `pnpm --filter @booking/api test:integration` | integration tests against Postgres |
| `pnpm lint` · `pnpm typecheck` · `pnpm build` | across every package |
| `pnpm translations` | the translation editor |
| `pnpm --filter @booking/marketing screens` | retake the marketing screenshots |
