-- 時間割の共有(送信/受信)。送った時点の写しを相手の受信箱に30日間置く。
-- migrate.php は sql/ の全ファイルを毎回実行するので、何度実行しても同じ結果になるように書く。
-- users と courses を作っているファイルより後ろに並ぶ名前にすること。

CREATE TABLE IF NOT EXISTS timetable_shares (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sender_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient_id  bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    academic_year smallint NOT NULL CHECK (academic_year BETWEEN 2000 AND 2100),
    quarter       smallint NOT NULL CHECK (quarter BETWEEN 1 AND 4),
    year_name     text NOT NULL DEFAULT '' CHECK (char_length(year_name) <= 120),
    -- 送った時点の講義の写し [{day, period, name, teacher, room, color}]。講義がないQは []
    courses       jsonb NOT NULL DEFAULT '[]'::jsonb,
    sent_at       timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL DEFAULT now() + interval '30 days',
    -- 同じ相手に同じ年度・同じQを送り直すと、この1行が上書きされる
    CONSTRAINT timetable_shares_unique UNIQUE (sender_id, recipient_id, academic_year, quarter),
    CONSTRAINT timetable_shares_not_self CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS timetable_shares_recipient_idx ON timetable_shares (recipient_id, expires_at);
CREATE INDEX IF NOT EXISTS timetable_shares_sender_idx ON timetable_shares (sender_id, expires_at);

-- 送信先に使える相手のリスト(送信に成功した相手だけが入る)
CREATE TABLE IF NOT EXISTS timetable_share_contacts (
    user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    contact_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    added_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, contact_id),
    CHECK (user_id <> contact_id)
);
