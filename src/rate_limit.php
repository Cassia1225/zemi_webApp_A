<?php
declare(strict_types=1);

// 試行回数の制限。$key には "login:メール" のような文字列を渡す

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MINUTES = 15;

/**
 * 試行を1回記録し、上限以内なら true を返す。
 * 記録と回数の確認を1つのSQLで行うので、同時に送られても上限を超えて通らない。
 */
function rate_limit_allow(string $key): bool
{
    $stmt = db()->prepare(
        'INSERT INTO rate_limits (key_hash, attempts, window_start) VALUES (?, 1, now())
         ON CONFLICT (key_hash) DO UPDATE SET
           attempts = CASE WHEN rate_limits.window_start > now() - make_interval(mins => ?)
                           THEN rate_limits.attempts + 1 ELSE 1 END,
           window_start = CASE WHEN rate_limits.window_start > now() - make_interval(mins => ?)
                               THEN rate_limits.window_start ELSE now() END
         RETURNING attempts'
    );
    $stmt->execute([hash('sha256', $key), RATE_LIMIT_WINDOW_MINUTES, RATE_LIMIT_WINDOW_MINUTES]);
    $allowed = (int) $stmt->fetchColumn() <= RATE_LIMIT_MAX;

    // 50回に1回、1日より古い記録と、期限から1日過ぎたトークンを消す（表が増え続けないように）
    // 掃除に失敗しても、ログインや登録そのものは止めない
    if (random_int(1, 50) === 1) {
        try {
            cleanup_old_records();
        } catch (Throwable $e) {
            error_log('cleanup_old_records: ' . $e->getMessage());
        }
    }
    return $allowed;
}

function cleanup_old_records(): void
{
    // 1回で消すのは各表 500 行まで（認証の応答を遅らせないため）。残りは次の回に消す
    $pdo = db();
    $pdo->exec("DELETE FROM rate_limits WHERE ctid IN (SELECT ctid FROM rate_limits WHERE window_start < now() - interval '1 day' LIMIT 500)");
    $pdo->exec("DELETE FROM email_verification_tokens WHERE ctid IN (SELECT ctid FROM email_verification_tokens WHERE expires_at < now() - interval '1 day' LIMIT 500)");
    $pdo->exec("DELETE FROM password_reset_tokens WHERE ctid IN (SELECT ctid FROM password_reset_tokens WHERE expires_at < now() - interval '1 day' LIMIT 500)");
}

function rate_limit_clear(string $key): void
{
    db()->prepare('DELETE FROM rate_limits WHERE key_hash = ?')->execute([hash('sha256', $key)]);
}
