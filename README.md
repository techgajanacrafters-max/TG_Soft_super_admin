# TGSoft Super Admin - Web Platform

Centralized administration and business management web application for the TGSoft ecosystem.

This web application is completely isolated from the existing Flutter mobile application (`Tg Soft/`).

## Technology Stack

- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript 5 (Strict Mode)
- **Library**: React 19
- **Styling**: Tailwind CSS
- **Icons**: Lucide React
- **Code Quality**: ESLint

## Getting Started

### 1. Environment Setup

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Configure your Firebase Web App credentials for the verified target Firebase project:
- Target Project ID: `tgsoft-b75d5`
- Use the active Web App configuration for `tgsoft-b75d5`; do not use the legacy `kidscar-45c82` configuration or commit `.env.local`.

### 2. Run Local Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Production Build & Verification

```bash
npm run build
npm run lint
```

## Module 2: Super Admin Authentication

Super Admin access is granted only by a trusted Firebase custom claim:

- `superAdmin: true`

The `/login` route authenticates an email/password account through Firebase Authentication,
then submits the fresh ID token to `/api/auth/session`. The server verifies the token and
claim with Firebase Admin SDK before issuing an HttpOnly session cookie. The protected
`/admin` route and privileged API routes revalidate that cookie server-side.

### Bootstrap a first Super Admin

1. Configure Firebase Admin credentials in `.env.local`.
2. Explicitly identify one existing Firebase Authentication account:

```bash
npm run bootstrap:admin -- --email=admin@tgsoft.com
```

Or by UID:

```bash
npm run bootstrap:admin -- --uid=<FIREBASE_AUTH_UID>
```

The bootstrap tool refuses users found in `business_owners`, is idempotent, and never creates
accounts or hardcodes passwords. To revoke the claim:

```bash
npm run bootstrap:admin -- --email=admin@tgsoft.com --revoke
```

Session durations default to 5 days and may be configured with
`SUPER_ADMIN_SESSION_EXPIRY_MS` and `SUPER_ADMIN_REMEMBER_SESSION_EXPIRY_MS`. Both values are
clamped to 5 minutes through 14 days.

## Module 3: Platform Dashboard

The `/admin` dashboard and `/api/admin/dashboard` require a server-verified Super Admin session.
Date filters use UTC calendar days and apply to date-based analytics and activities.

Owner totals come from `business_owners`; active access combines the profile account status, Firebase
Auth disabled state, and any current subscription. Subscription counts, expiry status, plan
distribution, renewals within seven days, owner registrations, and subscription-history activity
are derived from `subscriptions` and `subscription_history`. Date filters use inclusive UTC calendar
days for charts and activities, while account and subscription totals describe current records.
Revenue and payment metrics remain unavailable because there is no verified platform-payment
schema. Shop invoices and bills are operational sales, not subscription payments, and are excluded.
Dashboard data refreshes on demand and once per minute while the page is visible.

## Subscription Plan Configuration

The UI exposes exactly three fixed slots. No plan names, prices, durations, features, or limits are
seeded because no approved business values were found. Saving a configured slot uses the
Super-Admin-only `/api/admin/subscription-plans` route and the dedicated
`super_admin_subscription_plans/{plan-1|plan-2|plan-3}` collection. Each save is validated on the
server, version-checked, and records an immutable revision under that plan's `revisions` subcollection.
The API uses the Firebase Admin SDK; no browser-side Firestore writes or Firestore rules changes are
made.

Activating a plan permits new assignments. Deactivating it prevents future assignments only; it does
not remove existing owner access. Each save creates an immutable plan revision and triggers a retryable
snapshot synchronization in the Firebase Functions project. Eligible subscriptions receive the new
versioned plan terms; expiry, status, renewal dates, payment references, and owner access are preserved.
Snapshot changes append `plan_configuration_updated` history records. Inconsistent owner/Shop ID
mappings remain unchanged and are surfaced as `needs_review`.

## Module 4: Business Owner Management

The verified Flutter profile is `business_owners/{uid}` with `uid`, `shopId`, `ownerName`,
`businessName`, `mobileNumber`, `email`, optional `logoUrl`, and `createdAt` (an ISO string in the
Flutter model). Flutter loads owner profiles by Firebase UID and scopes employee, product, invoice,
and attendance records by `shopId`; employees are also scoped by `adminId`. New owner documents use
the actual Firebase Auth UID for both the document ID and `shopId`. The optional `address`,
`accountStatus`, and account-audit fields are additive; the Flutter model ignores unknown fields.

Owner listing and profile metrics are read-only for business records. Product and employee counts are
filtered to the owner Shop ID; invoice customer counts are derived from distinct invoice phone numbers
(or names when no phone is present), because no separate customer collection was found. Deactivate
changes only the owner's account access and status; subscription and business records are preserved.
Permanent removal requires typing the owner's UID, blocks account access, discovers owner-linked
documents across top-level Firestore collections, recursively removes matched documents and their
subcollections, deletes Firebase Auth, and verifies that the profile and references are gone. A
failed operation retains an owner-scoped recovery record for a safe retry and reports that deletion
is incomplete.

The Super Admin web Firebase target and Flutter Android configuration both identify
`tgsoft-b75d5`. The Flutter iOS and web generated options still identify `kidscar-45c82`; they were
not changed because changing Firebase project configuration requires explicit approval and the
correct app registrations. Cross-platform integration is therefore not verified.

Firebase Storage is not required by the Super Admin web app, and it has no upload path. Plan storage
limits remain configuration-only; storage usage is not reported or enforced. The Flutter product
image widget continues to use the bundled TG logo when an image is missing or unavailable.

The Super Admin enters and confirms the owner's initial password. It is sent to Firebase
Authentication only; it is not written to Firestore, logged, saved in browser storage, or returned by
the API. No first-login password change is forced. The Auth account is created disabled, while the
Flutter-compatible owner profile, Pending subscription, and initial history entry are written
atomically. Account access is enabled only after a Super Admin explicitly attests to externally
verified payment while activating the subscription. A password reset email remains an optional,
manual Owner Profile action. Deactivation and suspension disable Firebase Auth access. The Flutter
app has no subscription expiry enforcement or payment integration, so automatic lockout at a later
expiry is not provided by these web modules.

## Module 5: Subscription Management

No platform subscription or subscription-history schema was present in the Flutter app or live
project. The following additive Firestore schema is used:

- `subscriptions/{ownerUid}` is the single current subscription per owner. It contains `ownerUid`,
  `shopId`, `planId`, a versioned current `planSnapshot` (name, price, currency, duration, features,
  and limits), `planSnapshotVersion`, `status`, `startAt`, `expiresAt`, `renewalAt`, `createdAt`,
  `updatedAt`, `updatedByUid`, `version`, and `lastHistoryId`. The source is the existing
  `super_admin_subscription_plans` document.
- `subscription_history/{historyId}` is append-only from the application. Each record contains the
  owner UID and Shop ID, prior/new plan and expiry, prior/new status, action, payment reference,
  prior/new plan snapshots and versions where applicable, Super Admin UID/email, and timestamp.
  Subscription operations and their history creation share a Firestore transaction. Plan-sync history
  uses a deterministic per-owner/plan-version ID to make retries idempotent.

Persisted statuses are Pending, Active, and Suspended. Expiring Soon (within seven UTC days) and
Expired are derived consistently from `expiresAt`; reads do not silently rewrite records. Assignments
begin Pending. Since no payment processor or payment records are configured, paid operations require
a payment reference and explicit Super Admin attestation; this is an auditable manual assertion, not
automated processor verification. Cancellation is not exposed because it was not supported by the
existing application.

The employee-creation callable reads the current plan's employee limit directly, so limit edits take
effect immediately even while the snapshot worker is processing. Other current plan limits are copied
to subscription snapshots but are not currently enforced by the Flutter app; its inspected plan schema
has no branch limit. An existing subscription's expiry is not retroactively changed by a plan edit.
Activation and renewal read the latest plan configuration, so a changed duration applies on the next
activation or renewal; an upgrade/downgrade uses the selected plan's current version.

For initial synchronization after deploying the Functions trigger, re-save each existing plan once
from the authorized Super Admin page without changing its values. Confirm the plan reports
`complete`; review and correct any `needs_review` owner/Shop ID mappings before relying on those
snapshots. This is a production write and is not performed by this repository change.

Initial plan assignment is available only in the Create Owner workflow. It creates the disabled Auth
account, Flutter-compatible owner profile, pending subscription, and initial history record together.
The Subscription Management page lists and operates on existing subscriptions; it does not offer a
second assignment path.

The server uses the configured ADC identity and Firebase Admin SDK. It requires Firestore
get/list/create/update permissions and Firestore document-delete permission for permanent owner
removal, plus Firebase Auth `firebaseauth.users.create`, `firebaseauth.users.delete`, and
`firebaseauth.users.update` for account provisioning, rollback, and access control. These IAM
permissions are not granted by this application and must be approved and provisioned separately.
The Flutter `createEmployee` and `deleteEmployee` callable functions must also be deployed to the
Firebase project selected by the app, in `us-central1`. A callable `NOT_FOUND` response means the
function is not deployed to that selected project/region; it is not repaired by Firestore Rules.
Firestore Security Rules and Firebase project configuration are not changed here.

Focused checks:

```bash
npx tsx --test src/lib/dashboard/date-range.test.ts src/lib/subscription-plans/schema.test.ts
npx tsc --noEmit
npm run lint
npm run build
```

## Project Structure

```
super-admin-web/
├── src/
│   ├── app/                 # Next.js App Router (layout, pages, error boundaries)
│   │   ├── error.tsx        # Client error boundary
│   │   ├── global-error.tsx # Root global error boundary
│   │   ├── globals.css      # Global styles & Tailwind
│   │   ├── layout.tsx       # Root layout & metadata
│   │   ├── not-found.tsx    # 404 handler
│   │   └── page.tsx         # Initial foundation page
│   ├── components/          # Reusable UI components
│   │   └── layout/          # Layout components (Header, Footer)
│   ├── config/              # Site and application configuration
│   │   └── site.ts
│   ├── lib/                 # Core utilities & libraries
│   │   └── firebase/        # Safe Firebase client initialization
│   │       ├── client.ts
│   │       └── index.ts
│   └── types/               # TypeScript definitions
│       └── index.ts
├── .env.example             # Safe template for Firebase Web environment variables
├── .gitignore               # Ignored artifacts & environment secrets
├── eslint.config.mjs        # ESLint flat config
├── next.config.ts           # Next.js configuration
├── package.json             # Dependencies and scripts
└── tsconfig.json            # Strict TypeScript compiler options
```
#   t g s o f t  
 #   t g s o f t  
 #   t g s o f t  
 #   T G _ S o f t _ s u p e r _ a d m i n  
 #   T G _ S o f t _ s u p e r _ a d m i n  
 