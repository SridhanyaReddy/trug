# Trug web storefront

Use Node 22.13 or newer, install with npm ci, then run npm run lint and npm run build. Serve with npm start. The Next.js frontend uses the trug_api schema directly with the signed-in customer session. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY before building. Never supply a management token or service role to this frontend.

All customer screens run inside the storefront. No Expo build or Expo route rewrites are required. Razorpay hosted checkout is a separate provider page. The client checks the production provider mode and accepts only the provider hosts allowed by the Trug app. The order record is authoritative for payment and refund status. Support review and refund processing remain backend operations.

Delivery defaults to PIN 500050 until changed. The storefront uses market discovery and availability updates with a 30-second refresh fallback. An absent offer does not imply immediate delivery. Order details use customer broadcasts and polling. Rider tracking uses validated session packets and snapshots. Map tiles come from OpenStreetMap. Review tile capacity, attribution and location privacy before public rollout.

## Verification

Production build, TypeScript, lint and Chrome smoke tests passed locally. At 1440, 390 and 320 CSS pixels the catalogue, adding an item, checkout sign-in, reload persistence and search passed without app navigation. Run Get-Content verification/smoke.cjs.txt -Raw | node from frontend with the site on 127.0.0.1 port 3078 and Playwright Core in the sibling Trug workspace under tmp/web-check.

The combined synthetic workflow passed twice. Chrome used SMS test authentication and an actual local database order. The local payment simulator captured the order through the staging verification API. The provider-hosted payment navigation and external map tiles were blocked in the test browser. The browser displayed the rider position, delivery and confirmed refund. The backend test also checked authorization, duplicate capture, retries, proof of delivery, failure and return handling, stock and three refunds. Merchant, rider and refund approval steps used test API clients.

## Local test reproduction

Use only the isolated phase-one staging stack with synthetic users, test provider and 109 migrations ending at 20261228010000. The harness creates fixtures, changes local worker configuration and exercises staged refunds. It must never run against production. The app workspace contains the tested tmp/website-combined.mjs. The patch under verification records its differences from scripts/phase1-staging-flow.mjs for rebuilding a copy at tmp/website-combined.mjs. It requires Node 22+, Chrome and playwright-core installed under tmp/web-check.

Start the staging Edge runtime in the app workspace with supabase functions serve --workdir .expo/phase1-stage. In a separate shell set TRUG_LOCAL_STAGE to 1, NEXT_PUBLIC_STAGE_CITY to stage-web-market and the Next public URL and key to the isolated local Supabase API at http://127.0.0.1:60321 and its local anonymous key. Build and start Next on 127.0.0.1 port 3082 with that environment. Run node tmp/website-combined.mjs --gateway from the app workspace. Use a fresh shell for the production build. Never publish .next-local-stage.

## Outstanding release checks

Rotate all previously exposed service and management credentials. Review permissions and environment configuration. Verify the production SMS sender, authorized provider-hosted checkout, webhook handling, settlement, bank refunds, real rider GPS and delivery, and production monitoring. Verify actual recurring debits, payment-provider settlement, rider chat and real-world map updates with approved live test accounts. Verify load, privacy and accessibility requirements before public launch. No public deployment or real charge was performed.


## Account verification follow-up

In the isolated web build, Chrome passed synthetic SMS login and logout, profile persistence, address creation/removal, saving and unsaving a product, support ticket creation and reply, inbox and order history reads, subscription creation/pause/resume/cancellation, and wallet activity. A ₹50 wallet order was cancelled and refunded. An invalid coupon was blocked. A ₹5 coupon reduced another order to ₹45, which was also refunded. The receipt was fixed and retested to show the discount. No actual recurring debit was attempted.

Production public preflight found phone authentication enabled with automatic phone confirmation disabled. The payment availability endpoint reported online=true and mode=test. This blocks live web payment. The production dependency audit reported no known vulnerabilities at the time of the check. No live SMS, charge, refund, dispatch, or bank settlement was verified.
