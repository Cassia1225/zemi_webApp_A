<?php
declare(strict_types=1);

// 発表用のデモアカウントを、メール確認済みの状態で作る（H4）。
// Render ではメールを送れないので、登録からメール確認までは録画で見せ、当日はこのアカウントでログインする。
//
//   php bin/create_demo_user.php demo1@example.com デモ1
//
// パスワードはコマンド引数に書かず（シェルの履歴に残るため）、実行中に入力する。
// すでにあるメールアドレスなら、表示名とパスワードを上書きして確認済みにする。

require __DIR__ . '/../src/env.php';
require __DIR__ . '/../src/db.php';
require __DIR__ . '/../src/auth.php';

if (PHP_SAPI !== 'cli') {
    exit(1);
}

$email = normalize_email($argv[1] ?? '');
$displayName = trim($argv[2] ?? '');
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $displayName === '' || mb_strlen($displayName) > 20) {
    fwrite(STDERR, "使い方: php bin/create_demo_user.php メールアドレス 表示名（20文字まで）\n");
    exit(1);
}

fwrite(STDOUT, 'パスワード（8文字以上）: ');
$silent = stream_isatty(STDIN);
if ($silent) {
    shell_exec('stty -echo');
}
$password = rtrim((string) fgets(STDIN), "\r\n");
if ($silent) {
    shell_exec('stty echo');
    fwrite(STDOUT, "\n");
}

$problem = password_problem($password, $password);
if ($problem !== null) {
    fwrite(STDERR, $problem . "\n");
    exit(1);
}

$chars = 'abcdefghjkmnpqrstuvwxyz23456789';
$shareId = '';
for ($i = 0; $i < 12; $i++) {
    $shareId .= $chars[random_int(0, strlen($chars) - 1)];
}

$stmt = db()->prepare(
    'INSERT INTO users (email, public_share_id, display_name, password_hash, email_verified_at)
     VALUES (?, ?, ?, ?, now())
     ON CONFLICT (email) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        password_hash = EXCLUDED.password_hash,
        email_verified_at = COALESCE(users.email_verified_at, now()),
        session_version = users.session_version + 1
     RETURNING id, public_share_id'
);
$stmt->execute([$email, $shareId, $displayName, password_hash($password, PASSWORD_DEFAULT)]);
$row = $stmt->fetch();
echo "作成しました: {$email}（共有用ID {$row['public_share_id']}）\n";
