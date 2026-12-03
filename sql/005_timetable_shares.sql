-- 時間割の共有（2026-12-01 仕様）。持ち主が相手を追加すると、相手は持ち主の時間割を見られる。
-- 行があるあいだだけ閲覧でき、持ち主・閲覧者のどちらからでも行を消して共有をやめられる。
CREATE TABLE IF NOT EXISTS timetable_shares (
    owner_user_id  bigint      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewer_user_id bigint      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_user_id, viewer_user_id),
    CHECK (owner_user_id <> viewer_user_id)
);

-- 「共有してくれている人」の一覧を閲覧者側から引くため
CREATE INDEX IF NOT EXISTS timetable_shares_viewer_idx ON timetable_shares (viewer_user_id);
