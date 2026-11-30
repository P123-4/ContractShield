# ContractShield

A clean, installable demo for tracking contract renewals, notice deadlines, owners, and review risk.

> **UI experiment:** [Preview the latest design →](https://p123-4.github.io/ContractShield/preview/)
>
> **Stable app:** [Open the live ContractShield demo →](https://p123-4.github.io/ContractShield/) — no account, download, or setup required.

## Install it on your device

- **Desktop or Android:** open the demo and select **Install app**.
- **iPhone or iPad:** open it in Safari, tap **Share**, then **Add to Home Screen**.

The app works offline after its first load. Demo changes stay in that browser on that device.

## Screenshots

The screenshots show the responsive demo using fictional vendors and contract data.

**Desktop overview**

![ContractShield dashboard on desktop, with fictional demo data](docs/screenshots/contractshield-desktop-overview.png)

**Mobile overview**

![ContractShield dashboard on a phone, with fictional demo data](docs/screenshots/contractshield-mobile-overview.png)

## What you can explore

- Portfolio overview, renewal timeline, notice windows, and urgent actions.
- Searchable contract register with table and Kanban views.
- Vendor spend, explainable risk scores, clause evidence, and activity history.
- Administrator, Contract owner, Reviewer, and Viewer role previews.
- A simulated upload/review flow using fictional contract examples.

## Important demo limits

All vendors, contracts, values, and clauses are fictional. Upload analysis is simulated: the demo stores the filename and entered metadata, but does not read or upload document contents. Role selection is a UI preview, not authentication. Data stays in local browser storage and does not sync. **Do not use confidential agreements or personal data.**

<details>
<summary>Run locally or run tests</summary>

Requires Node.js 20 or newer. From the repository directory:

```sh
npm run dev
```

Open [http://localhost:4173](http://localhost:4173). Run the tests with `npm test`; run with Docker using `docker compose up --build`.

</details>

<details>
<summary>Product and developer documentation</summary>

- [Requirements and user stories](docs/requirements.md)
- [Architecture and threat considerations](docs/architecture.md)
- [Data model and ER diagram](docs/data-model.md)
- [PostgreSQL reference schema](docs/schema.sql)
- [Fictional case study](docs/case-study.md)
- [Contribution guide](CONTRIBUTING.md)
- [MIT license](LICENSE)

</details>
