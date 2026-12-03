<?php
declare(strict_types=1);

// メール確認済みのアカウントを作る（発表のデモ用。Render ではメールを送れないため）
//   php bin/create_user.php メールアドレス 表示名
// パスワードは画面に出さずに入力する。同じメールがあれば、パスワードと表示名を上書きして確認済みにする。

require __DIR__ . '/../src/env.php';
require __DIR__ . '/../src/db.php';
require __DIR__ . '/../src/auth.php';

if (PHP_SAPI !== 'cli' || $argc !== 3) {
    fwrite(STDERR, "使い方: php bin/create_user.php メールアドレス 表示名\n");
    exit(1);
}
$email = normalize_email($argv[1]);
$displayName = trim($argv[2]);
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $displayName === '' || mb_strlen($displayName) > 20) {
    fwrite(STDERR, "メールアドレスか表示名（1〜20文字）を確認してください\n");
    exit(1);
}

$password = getenv('DEMO_PASSWORD') ?: '';
if ($password === '') {
    fwrite(STDOUT, 'パスワード（8文字以上）: ');
    system('stty -echo 2>/dev/null');
    $password = rtrim((string) fgets(STDIN), "\r\n");
    system('stty echo 2>/dev/null');
    fwrite(STDOUT, "\n");
}
$problem = password_problem($password, $password);
if ($problem !== null) {
    fwrite(STDERR, $problem . "\n");
    exit(1);
}

$stmt = db()->prepare(
    'INSERT INTO users (email, public_share_id, display_name, password_hash, email_verified_at)
     VALUES (?, ?, ?, ?, now())
     ON CONFLICT (email) DO UPDATE SET
        display_name = EXCLUDED.display_name, password_hash = EXCLUDED.password_hash,
        email_verified_at = COALESCE(users.email_verified_at, now()),
        session_version = users.session_version + 1
     RETURNING id, public_share_id'
);
$stmt->execute([$email, new_share_id(), $displayName, password_hash($password, PASSWORD_DEFAULT)]);
$row = $stmt->fetch();
echo "作成しました: {$email}（共有用ID {$row['public_share_id']}）\n";
