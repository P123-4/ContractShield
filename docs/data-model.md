# Data model

This diagram describes the production PostgreSQL target; it is not the browser demo's persistence layer.

```mermaid
erDiagram
  vendors ||--o{ contracts : supplies
  owners ||--o{ contracts : owns
  contracts ||--o{ clauses : contains
  clause_rules ||--o{ clauses : detects
  contracts ||--o{ reminders : schedules
  contracts ||--o{ document_evidence : cites
  contracts ||--o{ audit_events : records
  owners ||--o{ audit_events : performs
  clauses ||--o{ document_evidence : supports

  vendors {
    uuid id PK
    text name
    text normalized_name UK
    timestamptz created_at
  }
  owners {
    uuid id PK
    text display_name
    text email UK
    text role
    boolean active
  }
  contracts {
    uuid id PK
    uuid vendor_id FK
    uuid owner_id FK
    text title
    date effective_date
    date renewal_date
    integer notice_period_days
    text timezone_name
    numeric annual_value
    text currency
    text status
    timestamptz created_at
    timestamptz updated_at
  }
  clause_rules {
    text rule_id PK
    text clause_type
    text pattern
    text risk_level
    integer version
    boolean enabled
  }
  clauses {
    uuid id PK
    uuid contract_id FK
    text clause_type
    text rule_id FK
    text extracted_text
    text risk_level
    numeric confidence
    boolean human_verified
    uuid verified_by FK
  }
  reminders {
    uuid id PK
    uuid contract_id FK
    text reminder_type
    timestamptz due_at
    integer escalation_level
    timestamptz resolved_at
    uuid resolved_by FK
  }
  audit_events {
    uuid id PK
    uuid contract_id FK
    uuid actor_id FK
    text event_type
    jsonb before_state
    jsonb after_state
    timestamptz occurred_at
  }
  document_evidence {
    uuid id PK
    uuid contract_id FK
    uuid clause_id FK
    text object_key
    text mime_type
    text sha256
    integer page_number
    integer start_offset
    integer end_offset
    text excerpt
    numeric extraction_confidence
  }
```

`owners` represent application identities for this initial model; a mature product should map users and roles to the identity provider rather than storing credentials here. Documents live in private object storage; `object_key` is not a public URL. Use database constraints and transactions for consistency, and append audit records in the same transaction as each mutation.
