-- Run once, as the database owner, in a dedicated Meetings database.
-- Pass the application role with psql -v app_role=...
\set ON_ERROR_STOP on
BEGIN;
REVOKE ALL ON DATABASE :"DBNAME" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"DBNAME" TO :"app_role";
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA meetings;
REVOKE ALL ON SCHEMA meetings FROM PUBLIC;
CREATE TABLE meetings.libraries (
    owner_id text PRIMARY KEY,
    revision bigint NOT NULL CHECK (revision >= 0),
    payload bytea,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((revision = 0) = (payload IS NULL))
);
CREATE TABLE meetings.receipts (
    owner_id text NOT NULL REFERENCES meetings.libraries(owner_id) ON DELETE CASCADE,
    operation_id uuid NOT NULL,
    fingerprint bytea NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    PRIMARY KEY (owner_id, operation_id),
    UNIQUE (owner_id, revision)
);
GRANT USAGE ON SCHEMA meetings TO :"app_role";
GRANT SELECT, INSERT, UPDATE ON meetings.libraries TO :"app_role";
GRANT SELECT, INSERT, DELETE ON meetings.receipts TO :"app_role";
COMMIT;
