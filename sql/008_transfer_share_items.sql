-- 1つの共有コードで複数の預けものを渡せるようにする（何度実行しても同じ結果になる）

CREATE TABLE IF NOT EXISTS transfer_share_items (
    share_id bigint NOT NULL REFERENCES transfer_shares(id) ON DELETE CASCADE,
    item_id bigint NOT NULL REFERENCES transfer_items(id) ON DELETE CASCADE,
    PRIMARY KEY (share_id, item_id)
);

CREATE INDEX IF NOT EXISTS transfer_share_items_item_idx ON transfer_share_items (item_id);

-- 対象は上の表に持つので、前の列は空でよい。発行済みのコードは上の表へ写す。
ALTER TABLE transfer_shares ALTER COLUMN item_id DROP NOT NULL;

INSERT INTO transfer_share_items (share_id, item_id)
SELECT id, item_id FROM transfer_shares WHERE item_id IS NOT NULL
ON CONFLICT DO NOTHING;
