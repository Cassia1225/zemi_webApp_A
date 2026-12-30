<?php

declare(strict_types=1);

// S01 ログイン

require __DIR__ . '/../../../src/bootstrap.php';

// 戻り先は画面 ID だけを受け取る（URL は受け取らない）。
// 制限にかかってパスワード再設定を挟んでも戻れるよう、受け取った画面 ID はセッションにも残す
$next = screen_id($_POST['next'] ?? $_GET['next'] ?? null);
if ($next !== null) {
    $_SESSION['login_next'] = $next;
} else {
    $next = screen_id($_SESSION['login_next'] ?? null);
}

if (current_user() !== null) {
    unset($_SESSION['login_next']);
    redirect(home_url($next));
}

$errors = [];
$email = '';
$limited = false;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_csrf();
    $email = normalize_email(post_string('email'));
    $password = post_string('password');
    // Render などでは REMOTE_ADDR が利用者の IP にならないため、メール単位で数える
    $limitKey = 'login:' . $email;

    // 成功時に取り消すので、照合の前に試行を記録する
    if (!rate_limit_allow($limitKey)) {
        $limited = true;
        $errors[] = 'ログインの試行回数が多すぎます。15分ほど待つか、パスワードを再設定してください';
    } else {
        $user = find_user_by_email($email);
        // メールが存在しないときもハッシュ照合を行い、応答時間の差を減らす
        $matched = password_verify($password, $user['password_hash'] ?? DUMMY_PASSWORD_HASH);

        if ($user === null || !$matched) {
            $errors[] = 'メールアドレスまたはパスワードが違います';
        } elseif ($user['email_verified_at'] === null) {
            $_SESSION['pending_email'] = $user['email'];
            $_SESSION['pending_password_hash'] = $user['password_hash'];
            redirect('/UI/Login/VerifyPending.php');
        } else {
            rate_limit_clear($limitKey);
            if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
                db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
                    ->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
            }
            login_user($user);
            unset($_SESSION['login_next']);
            redirect(home_url($next));
        }
    }
}

page_header('ログイン');
show_errors($errors);
?>


<?php if ($limited): ?>
    <p class="links"><a href="/UI/Login/ForgotPassword.php">パスワードを再設定する</a></p>
<?php endif; ?>
<form method="post">

    <?= csrf_field() ?>

    <?php if ($next !== null): ?>
        <input type="hidden" name="next" value="<?= h($next) ?>">
    <?php endif; ?>
    <label for="email">メールアドレス</label>
    <input type="email" id="email" name="email" value="<?= h($email) ?>" autocomplete="username" required autofocus placeholder="example@gmail.com">
    <label for="password">パスワード</label>
    <input type="password" id="password" name="password" autocomplete="current-password" required placeholder="password">
    <button type="submit">ログイン</button>
</form>
<p class="links">
    <a href="/UI/Login/Register.php">新規登録</a>
    <a href="/UI/Login/ForgotPassword.php">パスワードを忘れた場合</a>
</p>
<?php
page_footer();
