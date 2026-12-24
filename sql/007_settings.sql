-- 設定で選ぶ、ポモドーロの次の区間の始め方。false は手動、true は自動
ALTER TABLE users ADD COLUMN IF NOT EXISTS pomodoro_auto_start boolean NOT NULL DEFAULT false;
