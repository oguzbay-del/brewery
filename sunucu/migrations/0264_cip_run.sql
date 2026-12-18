-- K2: CIP (clean in place) log of vessels and containers. Rows are append-only for the API.
SET LOCAL ROLE app_owner;

CREATE TABLE cip_run (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    target_kind   text NOT NULL CHECK (target_kind IN ('vessel', 'container')),
    -- Ids of vessels or containers. An array cannot hold a foreign key; the handler checks them.
    target_ids    uuid[] NOT NULL CHECK (cardinality(target_ids) >= 1),
    program       text NOT NULL CHECK (char_length(btrim(program)) >= 1 AND char_length(program) <= 200),
    chemical      text CHECK (chemical IS NULL OR char_length(chemical) <= 200),
    concentration double precision CHECK (concentration IS NULL OR concentration > 0),
    temperature   double precision CHECK (temperature IS NULL OR temperature >= 0),
    started_at    timestamptz NOT NULL,
    ended_at      timestamptz NOT NULL,
    result        text NOT NULL CHECK (result IN ('pass', 'fail')),
    note          text CHECK (note IS NULL OR char_length(note) <= 2000),
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid NOT NULL REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (ended_at >= started_at)
);
CREATE INDEX cip_run_started_idx ON cip_run (workspace_id, started_at DESC);

SELECT secure_workspace_table('cip_run', 'append', 'SELECT, INSERT');

RESET ROLE;
