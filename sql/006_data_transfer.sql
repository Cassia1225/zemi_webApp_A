CREATE TABLE IF NOT EXISTS transfer_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('file', 'text')),
    text_body text CHECK (char_length(text_body) <= 20000),
    file_name text CHECK (char_length(file_name) <= 200),
    mime_type text,
    size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 0 AND 20971520),
    r2_key text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    deleted_at timestamptz,
    CHECK (
        (kind = 'file' AND r2_key IS NOT NULL AND file_name IS NOT NULL AND mime_type IS NOT NULL AND text_body IS NULL)
        OR
        (kind = 'text' AND r2_key IS NULL AND file_name IS NULL AND mime_type IS NULL AND text_body IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS transfer_items_owner_idx ON transfer_items (owner_id, expires_at)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS transfer_items_expires_idx ON transfer_items (expires_at);

CREATE TABLE IF NOT EXISTS transfer_shares (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id bigint NOT NULL REFERENCES transfer_items(id) ON DELETE CASCADE,
    code_hmac text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS transfer_shares_item_idx ON transfer_shares (item_id, expires_at)
    WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS transfer_shares_expires_idx ON transfer_shares (expires_at);
