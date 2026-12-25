<?php

declare(strict_types=1);

// 登録・ログイン・トークン処理の共通部分

// 1回だけ使えるリンクの種類。値はトークンを保存する表の名前
enum TokenType: string
{
    case EmailVerification = 'email_verification_tokens';
    case PasswordReset = 'password_reset_tokens';
}

const VERIFY_TOKEN_HOURS = 24;
const RESET_TOKEN_MINUTES = 30;
const PASSWORD_MIN_LENGTH = 8;
const DISPLAY_NAME_MAX_LENGTH = 20;
const PASSWORD_MAX_BYTES = 72; // bcryptは72バイトより後を無視するため

// 存在しないメールでも同じ時間がかかるよう照合に使う、誰のものでもないハッシュ
const DUMMY_PASSWORD_HASH = '$2y$12$LaeokbNBHCpyhmk3Klt4iemS5ig2v05uSYiLFPJ8/spY8qG9cUPOi';

function normalize_email(string $email): string
{
    return mb_strtolower(trim($email));
}

/** 表示名の問題があれば理由を返す。問題なければ null。前後の空白は、呼ぶ側で除いてから渡す */
function display_name_problem(string $name): ?string
{
    if ($name === '' || mb_strlen($name) > DISPLAY_NAME_MAX_LENGTH) {
        return '表示名は1〜' . DISPLAY_NAME_MAX_LENGTH . '文字で入力してください';
    }
    return null;
}

/** パスワードの問題があれば理由を返す。問題なければ null */
function password_problem(string $password, string $confirm): ?string
{
    if (mb_strlen($password) < PASSWORD_MIN_LENGTH) {
        return 'パスワードは' . PASSWORD_MIN_LENGTH . '文字以上にしてください';
    }
    if (strlen($password) > PASSWORD_MAX_BYTES) {
        return 'パスワードが長すぎます（半角で' . PASSWORD_MAX_BYTES . '文字まで）';
    }
    if ($password !== $confirm) {
        return '確認用のパスワードが一致しません';
    }
    return null;
}

// Home の中で開ける画面の ID。ログイン後の戻り先はこの一覧からだけ組み立てる（M4）。
// URL をそのまま信じると、よそのサイトへ飛ばす踏み台にされるため。Home の data-screen と合わせる。
const APP_SCREENS = ['timetable', 'relax', 'transfer', 'receive', 'settings'];

/** 戻り先の画面 ID を確かめる。一覧にないものは null */
function screen_id(mixed $value): ?string
{
    return is_string($value) && in_array($value, APP_SCREENS, true) ? $value : null;
}

/** ログイン後に開く URL。画面 ID は Home.js が # から読み取って開く */
function home_url(?string $screen = null): string
{
    return '/UI/Home/index.php' . ($screen === null ? '' : '#' . $screen);
}

function find_user_by_email(string $email): ?array
{
    $stmt = db()->prepare('SELECT * FROM users WHERE email = ?');
    $stmt->execute([$email]);
    return $stmt->fetch() ?: null;
}

/** 今ログインしている本人を返す。ログインしていなければ null */
function current_user(): ?array
{
    static $user = false;
    if ($user !== false) {
        return $user;
    }
    $user = null;

    if (!isset($_SESSION['user_id'])) {
        return null;
    }
    if (time() - ($_SESSION['last_seen'] ?? 0) > SESSION_IDLE_SECONDS) {
        logout_user();
        return null;
    }

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([$_SESSION['user_id']]);
    $row = $stmt->fetch();

    // パスワード再設定後の古いログインや、削除済みアカウントを通さない
    if (
        !$row || $row['email_verified_at'] === null
        || (int) $row['session_version'] !== ($_SESSION['session_version'] ?? -1)
    ) {
        logout_user();
        return null;
    }

    $_SESSION['last_seen'] = time();
    $user = $row;
    return $user;
}

/** 画面用：未ログインならログイン画面へ移動する */
function require_login(): array
{
    $user = current_user();
    if ($user === null) {
        redirect('/UI/Login/Login.php');
    }
    return $user;
}

/** Home の iframe で開く画面用：未ログインなら、画面全体をログイン画面へ移す。ログイン後は $screen に戻る */
function require_login_in_home(string $screen): array
{
    $user = current_user();
    if ($user === null) {
        redirect_top('/UI/Login/Login.php?next=' . $screen);
    }
    return $user;
}

/** API用：未ログインなら401のJSONを返して終了する */
function require_login_api(): array
{
    api_begin();
    $user = current_user();
    if ($user === null) {
        api_error(401, 'UNAUTHENTICATED', 'ログインしてください。');
    }
    return $user;
}

/** 設定で大事な操作をする前に、今のパスワードを確かめる。問題があれば理由を返す。問題なければ null */
function current_password_problem(array $user, string $password): ?string
{
    // 同時に送られても上限を超えないよう、照合の前に試行を記録する
    if (!rate_limit_allow('password:' . $user['id'])) {
        return '試行回数が多すぎます。15分ほど待ってからお試しください';
    }
    return password_verify($password, $user['password_hash']) ? null : '今のパスワードが違います';
}

/** ログイン中の本人のパスワードを変え、ほかの端末のログインを切る。同時に別の変更があったときは false */
function change_password(array $user, string $password): bool
{
    $version = db_transaction(function (PDO $pdo) use ($user, $password): int|false {
        $update = $pdo->prepare(
            'UPDATE users SET password_hash = ?, session_version = session_version + 1
             WHERE id = ? AND password_hash = ? RETURNING session_version'
        );
        $update->execute([password_hash($password, PASSWORD_DEFAULT), $user['id'], $user['password_hash']]);
        $version = $update->fetchColumn();
        $pdo->prepare('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = ? AND used_at IS NULL')
            ->execute([$user['id']]);
        return $version;
    });
    if ($version === false) {
        return false;
    }

    // login_user() は使わない。CSRF トークンを作り直すと、開いたままの時間割や転送で保存できなくなるため
    session_regenerate_id(true);
    $_SESSION['session_version'] = (int) $version;
    rate_limit_clear('password:' . $user['id']);
    return true;
}

function login_user(array $user): void
{
    session_regenerate_id(true); // ログイン前のセッションIDを使い回させない
    unset($_SESSION['csrf_token'], $_SESSION['pending_email'], $_SESSION['pending_password_hash']);
    $_SESSION['user_id'] = (int) $user['id'];
    $_SESSION['session_version'] = (int) $user['session_version'];
    $_SESSION['last_seen'] = time();
}

function logout_user(): void
{
    $_SESSION = [];
    session_regenerate_id(true); // 古いセッションを消して、空の新しいセッションに切り替える
}

function token_hash(string $token): string
{
    return hash('sha256', $token);
}

/**
 * 確認メールを送る。登録時のパスワードはトークン側に持たせ、リンクを確認したときだけ反映する。
 * 同じメールで他人が登録しても、本人のパスワードが書き換えられないようにするため。
 */
function send_verification_mail(array $user, string $passwordHash): bool
{
    $token = bin2hex(random_bytes(32));
    $pdo = db();
    $pdo->prepare(
        'UPDATE email_verification_tokens SET used_at = now()
         WHERE user_id = ? AND pending_password_hash = ? AND used_at IS NULL'
    )->execute([$user['id'], $passwordHash]);
    $pdo->prepare(
        'INSERT INTO email_verification_tokens (user_id, token_hash, pending_password_hash, expires_at)
         VALUES (?, ?, ?, now() + make_interval(hours => ?))'
    )->execute([$user['id'], token_hash($token), $passwordHash, VERIFY_TOKEN_HOURS]);

    $url = rtrim(env('APP_URL'), '/') . '/UI/Login/Verify.php?token=' . $token;
    return send_mail(
        $user['email'],
        '【学生サポートアプリ】メールアドレスの確認',
        "下のリンクを開いて、メールアドレスの確認を完了してください。\n\n{$url}\n\n"
            . 'リンクの有効期限は' . VERIFY_TOKEN_HOURS . "時間です。\n心当たりがない場合は、このメールを無視してください。"
    );
}

function send_reset_mail(array $user): bool
{
    $token = bin2hex(random_bytes(32));
    $pdo = db();
    $pdo->prepare('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = ? AND used_at IS NULL')
        ->execute([$user['id']]);
    $pdo->prepare(
        'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, now() + make_interval(mins => ?))'
    )->execute([$user['id'], token_hash($token), RESET_TOKEN_MINUTES]);

    $url = rtrim(env('APP_URL'), '/') . '/UI/Login/ResetPassword.php?token=' . $token;
    return send_mail(
        $user['email'],
        '【学生サポートアプリ】パスワードの再設定',
        "下のリンクから新しいパスワードを設定してください。\n\n{$url}\n\n"
            . 'リンクの有効期限は' . RESET_TOKEN_MINUTES . "分です。\n心当たりがない場合は、このメールを無視してください。"
    );
}

/** トークンが今も使えるなら、その行を返す（消費はしない）。無効なら null */
function find_valid_token(TokenType $type, string $token): ?array
{
    $stmt = db()->prepare(
        "SELECT * FROM {$type->value} WHERE token_hash = ? AND used_at IS NULL AND expires_at > now()"
    );
    $stmt->execute([token_hash($token)]);
    return $stmt->fetch() ?: null;
}

/** トークンを1回だけ消費して、その行を返す。無効なら null */
function consume_token(TokenType $type, string $token): ?array
{
    $stmt = db()->prepare(
        "UPDATE {$type->value} SET used_at = now()
         WHERE token_hash = ? AND used_at IS NULL AND expires_at > now()
         RETURNING *"
    );
    $stmt->execute([token_hash($token)]);
    return $stmt->fetch() ?: null;
}
