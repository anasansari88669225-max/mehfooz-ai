BEGIN;

CREATE SCHEMA IF NOT EXISTS mehfooz;
REVOKE ALL ON SCHEMA mehfooz FROM PUBLIC;
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mehfooz_api') THEN
        CREATE ROLE mehfooz_api NOLOGIN;
    END IF;
END $$;
SET LOCAL search_path TO mehfooz, pg_catalog;

CREATE TABLE IF NOT EXISTS incidents (
    tracking_id TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    location_label TEXT NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    status TEXT NOT NULL CHECK (status IN ('reported','under_review','in_progress','resolved')),
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL,
    department TEXT NOT NULL,
    analysis TEXT NOT NULL,
    analysis_source TEXT NOT NULL,
    modalities TEXT NOT NULL,
    synthetic INTEGER NOT NULL CHECK (synthetic IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS incidents_created ON incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS incidents_duplicate_window ON incidents(category, synthetic, created_at DESC);
CREATE TABLE IF NOT EXISTS timeline (
    event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tracking_id TEXT NOT NULL REFERENCES incidents(tracking_id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS timeline_incident ON timeline (tracking_id, event_id);
CREATE TABLE IF NOT EXISTS duplicates (
    first_id TEXT NOT NULL REFERENCES incidents(tracking_id) ON DELETE CASCADE,
    second_id TEXT NOT NULL REFERENCES incidents(tracking_id) ON DELETE CASCADE,
    distance_m INTEGER,
    minutes_apart INTEGER NOT NULL,
    shared_tags TEXT NOT NULL,
    rationale TEXT NOT NULL,
    decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','confirmed','dismissed')),
    CHECK (first_id < second_id),
    PRIMARY KEY (first_id, second_id)
);
CREATE INDEX IF NOT EXISTS duplicates_second ON duplicates (second_id);

CREATE TABLE IF NOT EXISTS upload_tickets (
    id text PRIMARY KEY,
    assets jsonb NOT NULL,
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    claimed boolean NOT NULL DEFAULT false,
    cleaned boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS upload_tickets_issued ON upload_tickets (issued_at);
CREATE INDEX IF NOT EXISTS upload_tickets_cleanup ON upload_tickets (expires_at) WHERE NOT cleaned;

ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE timeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE duplicates ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY incidents_api ON incidents TO mehfooz_api USING (true) WITH CHECK (true);
CREATE POLICY timeline_api ON timeline TO mehfooz_api USING (true) WITH CHECK (true);
CREATE POLICY duplicates_api ON duplicates TO mehfooz_api USING (true) WITH CHECK (true);
CREATE POLICY upload_tickets_api ON upload_tickets TO mehfooz_api USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA mehfooz TO mehfooz_api;
GRANT SELECT, INSERT, UPDATE ON incidents, timeline, duplicates TO mehfooz_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON upload_tickets TO mehfooz_api;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA mehfooz TO mehfooz_api;
COMMIT;
