# Product scope and requirements

## Problem

Organizations often track vendor contracts, notice periods, obligations, and accountable owners in separate systems. That fragmentation makes it difficult to find the controlling terms, act before renewal deadlines, or explain why a review was prioritized. ContractShield brings those signals together in a searchable contract repository.

## Demo scope

The current implementation is a browser-only prototype with fictional seed records and local browser persistence. It demonstrates the main review workflow but does not connect to a server, parse document contents, send reminders, or enforce identity and authorization. Refer to [architecture.md](architecture.md) for the production boundary.

### User stories

1. **Upload a contract:** As a contract administrator, I want to add a supported PDF or DOCX file and create a contract record so that an agreement enters the review queue. In the demo, file extension and size are checked and only the filename is retained; no bytes are stored or parsed.
2. **Add metadata:** As a contract owner, I want to enter a vendor, annual value, owner, renewal date, and notice period so that the portfolio is searchable and renewal deadlines can be calculated. Invalid dates, duplicate vendor/name pairs, unsupported extensions, and oversized files are rejected.
3. **Review deadlines:** As a reviewer, I want upcoming renewal and notice dates displayed with urgency so that I can act before a renewal locks in.
4. **Assign owners:** As an administrator, I want each agreement to have a named owner so that someone is accountable for reviewing its obligations.
5. **Record resolutions:** As a reviewer, I want to resolve a reminder and see who resolved it in the event history so that follow-up is auditable.
6. **Search metadata:** As a portfolio user, I want to search vendors, contract names, owners, categories, and clause evidence, then filter by risk level.
7. **Understand risk:** As a legal or procurement reviewer, I want a score with explicit factors so that prioritization is explainable and can be challenged.
8. **Verify extracted terms:** As a reviewer, I want confidence and source evidence shown with extracted clauses so that an automated extraction is never treated as authoritative without human verification.

## Risk rules in the demo

The score is an additive triage heuristic, capped at 100. A missing owner adds 25 points; a notice deadline passed/today adds 35, within 30 days adds 30, and within 60 days adds 15; high-risk clauses add 20 points each, capped at 30; annual value of at least USD 100,000 adds 15. Scores of 60+ are high, 30–59 medium, and below 30 low. These thresholds are illustrative, not legal advice or a calibrated model.

## Deferred production requirements

- Server-side authentication and role enforcement (viewer, reviewer, contract owner, administrator).
- PDF/DOCX text extraction, OCR for scans, configurable clause rules, evidence offsets, confidence, and human approval.
- PostgreSQL persistence, encrypted object storage, duplicate detection robust to document identity, and immutable audit events.
- Timezone-aware background renewal scheduling, escalation policies, alert delivery, retries, and periodic risk reevaluation.
- Integration and permission tests, accessibility audit, production deployment, monitoring, backups, restore drills, and dependency/security scanning.

These are not implemented by the browser demo. Keep real agreements out of this public repository.
