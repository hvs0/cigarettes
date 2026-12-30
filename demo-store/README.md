# Studio Store — working portfolio demonstration
This is a separate, generic, fictional e-commerce sandbox. The original legacy frontend is unchanged. **Do not deploy the repository root** and do not advertise, sell or deliver tobacco, cigarettes, e-cigarettes or other regulated goods. The catalogue contains only synthetic ordinary stationery/home/accessories examples. No real or personal customer data, payment, shipping addresses, marketplace orders, delivery provider, commercial launch, or merchant integrations are accepted. All prices and tracking are demo-only. India MoHFW issued an [online tobacco sales advisory dated 22 Jan 2025](https://ntcp.mohfw.gov.in/assets/document/CIRCULAR-ADVISORY/Advisiory%20dated%2022.01.2025.pdf); legal/regulatory review is required before any different product or real commercial launch.
## Run locally (no services or credentials)
Requires Node 24+.
```sh
cd demo-store
npm ci
npm test
npm start
```
Open **http://127.0.0.1:8787** (use this exact loopback origin). Local SQLite persists `demo.sqlite` (untracked), with real products/cart/order/item/session tables. Set `DEMO_DB=:memory:` to use ephemeral data. There is no purchase or real delivery. The catalog, bag, orders, theme and simulated delivery stages are functional; checkout computes integer prices on the server and snapshots items atomically.
## Architecture
Browser UI → same-origin JSON API (server-minted opaque HttpOnly SameSite cookie, origin and custom-header validation) → Node SQLite locally **or** Cloudflare Worker → server-only, restricted Supabase PostgreSQL RPC. All demo state is separated by a hashed random session; no account sign-in or personal details. A session expires in 24 hours; caps: six fixed products, at most ten of each, twenty orders, 5,000 active demo sessions. No client price/actor/status injection. Orders are idempotent by per-session request ID. Tracking advances only the caller's own exact order, never actual courier data. Database RLS enabled on all hosted tables; direct anon/authenticated schema/table/RPC access denied. The service key is a server secret and never embedded in frontend. Do not reuse an existing production database or service-role key.
## Optional hosted demo, free-first, owner setup only
No cloud service, database, DNS, paid resource or deployment has been created here. Verify current limits and choose free plans only; disable public exposure or stop if any paid feature/resource is required.
1. Create a **new isolated** Supabase test project. Run `supabase/001_demo.sql` in its SQL Editor. Read the SQL and use `002_policy_test.sql` in a local/test DB for rollback-safe policy proof. Never run the test on a customer database.
2. Copy `wrangler.example.jsonc` to a local untracked `wrangler.jsonc`, replace the example Supabase project URL. Keep assets directory **demo-store/public only**. Do not deploy the repository root or legacy content.
3. From demo-store, create a Worker using Cloudflare's official dashboard/CLI. Configure `SUPABASE_URL` as a normal environment variable and `SUPABASE_SERVER_KEY` as a **Worker secret** (legacy Supabase service-role JWT on this isolated project). Never put it in source, browser, logs or a screenshot. Use your own connected accounts; no credentials required from a collaborator. 
4. Use the free Workers plan and run a staging deployment only after review, with access limited to testers where possible. Check catalog, two separate browser sessions, CSRF refusal and no private response caching. The application does not offer a public production launch or real payments.
5. Android Chrome: menu → Install app/Add to Home Screen. iOS Safari: Share → Add to Home Screen. Manifest and service worker are provided; it is online-only with no Cache Storage or private API cache. Actual install prompt depends on browser support and HTTPS; native Android/iOS binaries are not claimed.
Official setup: [Cloudflare static assets](https://developers.cloudflare.com/workers/static-assets/), [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [Supabase database functions](https://supabase.com/docs/guides/database/functions), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
## Tests and limitations
`npm test` executes genuine local SQLite API tests for order price/atomic snapshot/idempotency, account-session isolation, invalid or foreign requests and tracking, plus hosted configuration/PWA tests. The rollback-only PostgreSQL policy regression runs in pinned PGlite (an in-memory PostgreSQL WASM engine). Hosted Supabase deployment still requires owner setup and verification; do not claim production certification until checked in the intended isolated environment. No external services, credentials, real users, payments or deliveries are exercised. No real-world compliance claim.

## Demonstration materials
- [Studio Store Project Demo (.pptx)](docs/Studio-Store-Project-Demo.pptx): seven editable slides with actual local test screenshots, architecture, setup, and scope.
- [Silent screenshot walkthrough (.mp4)](docs/Studio-Store-Silent-Walkthrough.mp4): 25-second sequence of ten actual captured application states; not continuous live footage. No audio or real customer/transaction data.
