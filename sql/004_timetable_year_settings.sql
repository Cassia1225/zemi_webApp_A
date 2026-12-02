-- 年度に付けた名前と並び順を端末間で共有する。
ALTER TABLE timetable_years
    ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS sort_order smallint;
