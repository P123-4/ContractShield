# ContractShield

ContractShield is a contract operations demo for teams that need one reliable view of vendor agreements, renewal dates, notice periods, owners, and review risk. It turns scattered contract files and calendar reminders into a searchable workflow with visible evidence and a clear next action.

**[Open the live demo and install ContractShield](https://p123-4.github.io/ContractShield/)** — click **Install app** or the install callout inside the app. On iPhone/iPad Safari, choose **Share → Add to Home Screen**.

> **Demo data only.** Every vendor, contract, value, and clause in this repository is fictional. Do not upload confidential agreements: the demo runs entirely in your browser and does not provide production authentication, server-side storage, or document extraction.

## Run the demo

Requires Node.js 20 or newer. No package installation is needed.

```sh
npm run dev
```

Open [http://localhost:4173](http://localhost:4173). The dashboard starts with synthetic records; edits and alert resolutions are kept in this browser's local storage. Use **Reset demo data** in the profile menu to restore the seed.

On Windows PowerShell, if script execution blocks `npm`, run `npm.cmd run dev` instead. To run locally with Docker, use the commands below.

ContractShield is installable as a Progressive Web App (PWA). On the public HTTPS demo, choose **Install app** in the header or use your browser's install option. On iPhone/iPad Safari, open the Share menu and choose **Add to Home Screen**. The app shell also works offline after it has loaded once; data stays in that device's browser and does not sync.

Run the focused date and risk tests with:

```sh
npm test
```

Or run it in Docker:

```sh
docker compose up --build
```

The public installable demo is published at **https://p123-4.github.io/ContractShield/**.

## What works in this demo

- Explore a dark-first executive dashboard with portfolio ARR, 30/60/90-day renewal counts, pending notice windows, urgent actions, and a color-coded renewal timeline.
- Search and filter the contract register by risk/category; sort columns, select records for bulk actions, or switch between table and lifecycle Kanban views.
- Inspect circular risk scores, contributing factors, clause excerpts with confidence labels, deadlines, and event history in the contract drawer.
- Browse vendor cards with aggregate annual spend, contract counts, and average risk.
- Preview Administrator, Contract owner, Reviewer, and Viewer action permissions; these role controls are a UI demo, not authentication or a security boundary.
- Add a contract record using a PDF/DOCX filename and metadata. The animated extraction step is explicitly simulated and flags suggestions for human verification.
- Toggle and persist dark/light appearance; install the responsive PWA for an app-like experience.

The upload interaction validates file extension and size in the browser, then keeps only the filename and entered metadata. The simulated analysis does **not** inspect, upload, or parse file bytes. Browser role selection only demonstrates UX permissions and is not an authorization boundary.
The installed app caches only the static shell and synthetic demo; it never stores document bytes.

## Product rationale

Renewal windows are easy to miss when agreements, owners, and notice rules live in separate inboxes and spreadsheets. A missed notice period can lock a company into unwanted spend; missing ownership makes it harder to review terms before the deadline. ContractShield makes the agreement, its deadlines, accountability, and review evidence visible together so teams can act early and explain what they did.

## Architecture summary

The current demo is a static HTML/CSS/JavaScript client served by a small Node.js server; fictional records and workflow changes live only in browser local storage. Date arithmetic and transparent risk rules are dependency-free and covered by Node tests. The production target is a React client, FastAPI service, PostgreSQL, private S3-compatible storage, OIDC, and queued workers; [docs/architecture.md](docs/architecture.md) details its APIs, threat considerations, and operational gaps. The static client is PWA-installable and can be published from this branch to GitHub Pages over HTTPS.

## Fictional case study

**Pinecone Labs** (fictional) had renewal terms spread across vendor PDFs and team calendars. A contract owner changed roles, and the notice deadline for a high-value analytics subscription was not visible to the procurement reviewer. In the ContractShield workflow, the agreement appears with its renewal and notice dates, an unassigned-owner/high-value risk explanation, and the clause evidence that needs confirmation. The reviewer can assign an owner, update metadata, and record a reminder resolution in the activity history. This illustrates how a shared, reviewable register can reduce the chance of an avoidable renewal; it does not claim measured customer outcomes.

## Project map

```text
.
├── index.html              # Accessible single-page demo
├── manifest.webmanifest    # Install name, scope, and app icons
├── service-worker.js       # Offline app-shell cache
├── icons/                  # Fictional ContractShield app icons
├── src/
│   ├── app.js              # UI, local demo workflow, and rendering
│   ├── contract-data.js    # Fictional seed records and pure business rules
│   └── styles.css          # Responsive design system
├── tests/
│   └── contract-data.test.js
├── docs/
│   ├── architecture.md     # Current demo, production boundary, threat notes, API sketch
│   ├── case-study.md       # Synthetic company scenario
│   ├── data-model.md       # Entities and ER diagram
│   ├── requirements.md     # Scope and user stories
│   └── schema.sql          # PostgreSQL reference schema
├── .github/
│   ├── ISSUE_TEMPLATE/
│   └── workflows/          # CI and GitHub Pages publishing
├── server.mjs              # Small static-file server for local demo
├── Dockerfile
├── docker-compose.yml
└── .github/workflows/pages.yml
```

## Security and production boundary

The demo has no account system, backend, database connection, encryption-at-rest, background workers, external object storage, telemetry, or production deployment. Browser local storage is not secure storage. Do not use this demo with real agreements or personal data.

The production direction, including role-based access, upload and parsing safeguards, audit requirements, alert scheduling, API examples, backups, and monitoring, is documented in [docs/architecture.md](docs/architecture.md). The PostgreSQL reference schema and entity relationships are in [docs/schema.sql](docs/schema.sql) and [docs/data-model.md](docs/data-model.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please use fictional data in issues, tests, and screenshots. The project is licensed under the [MIT License](LICENSE); see [CHANGELOG.md](CHANGELOG.md) for notable changes.

## Demo images

No screenshots or video are included yet. Add only images generated from the synthetic demo dataset; never use customer contracts or real vendor information.
