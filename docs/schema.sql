-- Reference PostgreSQL schema for a future server-backed deployment.
-- The browser demo does not connect to this database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE vendors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
    normalized_name text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE owners (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
    email text NOT NULL UNIQUE,
    role text NOT NULL CHECK (role IN ('viewer', 'reviewer', 'contract_owner', 'administrator')),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contracts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id uuid NOT NULL REFERENCES vendors(id),
    owner_id uuid REFERENCES owners(id),
    title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
    external_reference text,
    effective_date date,
    renewal_date date NOT NULL,
    notice_period_days integer NOT NULL CHECK (notice_period_days BETWEEN 0 AND 1095),
    notice_deadline date GENERATED ALWAYS AS (renewal_date - notice_period_days) STORED,
    timezone_name text NOT NULL DEFAULT 'UTC',
    annual_value numeric(14, 2) NOT NULL DEFAULT 0 CHECK (annual_value >= 0),
    currency char(3) NOT NULL DEFAULT 'USD',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'expired', 'terminated')),
    review_status text NOT NULL DEFAULT 'needs_review' CHECK (review_status IN ('needs_review', 'in_review', 'verified')),
    risk_score smallint CHECK (risk_score BETWEEN 0 AND 100),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (vendor_id, title),
    CHECK (effective_date IS NULL OR renewal_date >= effective_date)
);

CREATE TABLE clause_rules (
    rule_id text PRIMARY KEY,
    clause_type text NOT NULL,
    pattern text NOT NULL,
    risk_level text NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clauses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    clause_type text NOT NULL,
    rule_id text NOT NULL REFERENCES clause_rules(rule_id),
    extracted_text text NOT NULL,
    risk_level text NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
    confidence numeric(4, 3) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
    human_verified boolean NOT NULL DEFAULT false,
    verified_by uuid REFERENCES owners(id),
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (NOT human_verified OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);

CREATE TABLE reminders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    reminder_type text NOT NULL CHECK (reminder_type IN ('notice_deadline', 'renewal_review', 'document_review')),
    due_at timestamptz NOT NULL,
    escalation_level smallint NOT NULL DEFAULT 0 CHECK (escalation_level BETWEEN 0 AND 5),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
    assigned_to uuid REFERENCES owners(id),
    resolved_at timestamptz,
    resolved_by uuid REFERENCES owners(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (status = 'resolved' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)
        OR (status <> 'resolved' AND resolved_at IS NULL AND resolved_by IS NULL)
    )
);

CREATE TABLE audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id uuid REFERENCES contracts(id),
    actor_id uuid REFERENCES owners(id),
    event_type text NOT NULL,
    before_state jsonb,
    after_state jsonb,
    request_id text,
    occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE document_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    clause_id uuid REFERENCES clauses(id) ON DELETE SET NULL,
    object_key text NOT NULL UNIQUE,
    original_filename text NOT NULL,
    mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
    sha256 char(64) NOT NULL,
    page_number integer CHECK (page_number IS NULL OR page_number > 0),
    start_offset integer CHECK (start_offset IS NULL OR start_offset >= 0),
    end_offset integer CHECK (end_offset IS NULL OR end_offset >= start_offset),
    excerpt text,
    extraction_confidence numeric(4, 3) CHECK (extraction_confidence BETWEEN 0 AND 1),
    uploaded_by uuid NOT NULL REFERENCES owners(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX contracts_renewal_date_idx ON contracts (renewal_date) WHERE status = 'active';
CREATE INDEX contracts_notice_deadline_idx ON contracts (notice_deadline) WHERE status = 'active';
CREATE INDEX contracts_owner_idx ON contracts (owner_id);
CREATE INDEX clauses_contract_risk_idx ON clauses (contract_id, risk_level);
CREATE INDEX reminders_due_open_idx ON reminders (due_at, escalation_level) WHERE status = 'open';
CREATE INDEX audit_contract_recent_idx ON audit_events (contract_id, occurred_at DESC);
CREATE INDEX evidence_contract_idx ON document_evidence (contract_id);
CREATE INDEX contracts_search_idx ON contracts USING gin (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(external_reference, '')));
