-- Apply once after 001_sync.sql. Existing table grants cover these columns.
\set ON_ERROR_STOP on
ALTER TABLE meetings.libraries
    ADD COLUMN transfers jsonb NOT NULL DEFAULT '[]'
        CHECK (jsonb_typeof(transfers) = 'array' AND jsonb_array_length(transfers) <= 20);
