# Architecture, security, and operations

## Current demo

The running product is a static, dependency-free browser application served by a small Node.js HTTP server. Synthetic records are loaded from `src/contract-data.js`; all user changes are stored in browser `localStorage`. Pure date and risk calculations are shared with the Node test suite. The PWA manifest and service worker cache the static app shell for offline use; local storage remains device-specific and is not synchronized. Docker packages this static demo. `docs/schema.sql` is a PostgreSQL target model, not an active database.

The app's upload form allows a PDF/DOCX file up to 10 MiB and retains only its filename and user-entered metadata. It validates extension and size in the client, not MIME signatures or archive contents. No file bytes are sent to the server or parsed. The UI role selector is a visual preview and provides no security control.

## Production target

Recommended components: a TypeScript React client, FastAPI service, PostgreSQL, private S3-compatible object storage with server-side encryption, and a queue-backed worker for parsing and reminders. Integrate with an OIDC identity provider. Apply authorization on every API request; never rely on client-side role checks. Use configurable deterministic clause rules first, with optional AI extraction only as a review suggestion. Preserve document/page/offset evidence and confidence, and require a named reviewer to verify extracted values.

Store dates as SQL `date` when they represent contract calendar days. Store scheduled instants as `timestamptz`. Calculate the calendar notice date from renewal date and notice-period days in an explicitly selected contract timezone; schedule and display reminders in the owner's configured timezone. Use idempotent jobs and record delivery/escalation attempts.

### Suggested API shape

```http
POST /api/contracts
Content-Type: multipart/form-data
Authorization: Bearer <OIDC access token>
```

The server validates authenticated role, upload size, allowed extension, detected MIME type and file signature, archive limits, malware scan result, and duplicate hash before writing to private object storage. Respond `202 Accepted` with a contract ID and `review_status: "needs_review"` while parsing proceeds asynchronously.

```http
GET /api/contracts?query=analytics&risk=high&renewal_before=2027-06-01
GET /api/contracts/{id}
PATCH /api/contracts/{id}
POST /api/contracts/{id}/reminders/{reminder_id}/resolve
GET /api/contracts/{id}/events
GET /api/health
```

The API must validate date order and required metadata, avoid leaking object keys, and append an audit event transactionally for metadata, owner, role, clause verification, and reminder changes. Return structured errors with request IDs; do not put document contents or secrets in logs.

## Threat considerations

- **Confidential contracts:** never use real agreements in this public demo, issue attachments, CI artifacts, or screenshots. Production documents need private encrypted object storage, short-lived authorized download links, retention controls, access logs, and backup encryption.
- **Upload attacks:** enforce request-size limits at proxy and application layers; validate content by signature; reject polyglots and malformed/oversized archives; scan for malware; parse in isolated workers with CPU, memory, and wall-clock limits.
- **Unauthorized access:** production must authenticate and authorize every read, search, download, mutation, and reminder action. Validate owner and role server-side; protect audit records from alteration.
- **Prompt or parser injection:** treat document text as untrusted data. Extraction output is untrusted until a human confirms it. Never let document instructions alter system behavior or trigger external side effects.
- **Sensitive values and logs:** encrypt data in transit and at rest; use managed secrets; redact contract text, tokens, and personal data from logs. Apply least privilege and rotate credentials.
- **Date errors:** keep date-only terms separate from instants and test DST, leap years, notice cutoffs, and user timezone display.

## Monitoring, backup, deployment

The demo has no external telemetry, production database, backup, or restore mechanism. Its static PWA can be published via the included GitHub Pages workflow; that hosting is for the synthetic demo only and does not make the prototype suitable for confidential data. For production, emit structured request/job logs with correlation IDs and no contract contents; monitor health, queue lag, parse failures, reminder delivery, authorization denials, and database/storage capacity. Define retention and alert policies. Back up PostgreSQL with point-in-time recovery and encrypted object versioning; document a restore runbook and perform restore drills. Deploy behind TLS with a hardened reverse proxy, managed secrets, health checks, and staged migrations. Review security scans and dependency updates in CI.

The included CI runs the date/risk and static-server tests, Node syntax checks, applies the reference schema to PostgreSQL, and audits npm dependencies. GitHub Pages hosts only the static synthetic demo.
