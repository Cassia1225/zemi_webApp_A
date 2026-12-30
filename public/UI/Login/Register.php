<?php
declare(strict_types=1);

// S02 新規登録

require __DIR__ . '/../../../src/bootstrap.php';

if (current_user() !== null) {
    redirect('/UI/Home/index.php');
}

function new_share_id(): string
{
    // 紛らわしい文字を除いた中から12文字（暗号に使える乱数）
    return (new Random\Randomizer())->getBytesFromString('abcdefghjkmnpqrstuvwxyz23456789', 12);
}

$errors = [];
$email = '';
$displayName = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_csrf();
    $email = normalize_email(post_string('email'));
    $displayName = mb_trim(post_string('display_name')); // 全角の空白も除く
    $password = post_string('password');

    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
        $errors[] = 'メールアドレスの形式を確認してください';
    }
    $errors = array_merge($errors, array_values(array_filter([
        display_name_problem($displayName),
        password_problem($password, post_string('password_confirm')),
    ])));

    // ハッシュ計算と保存の前に回数を数え、同じメールでの大量登録を止める
    if ($errors === [] && !rate_limit_allow('register:' . $email)) {
        $errors[] = '登録の試行回数が多すぎます。しばらくしてからお試しください';
    }

    if ($errors === []) {
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = db()->prepare(
            'INSERT INTO users (email, public_share_id, display_name, password_hash)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (email) DO NOTHING
             RETURNING *'
        );
        $stmt->execute([$email, new_share_id(), $displayName, $hash]);
        $user = $stmt->fetch() ?: find_user_by_email($email);

        if ($user['email_verified_at'] !== null) {
            $errors[] = 'このメールアドレスはすでに登録されています';
        } else {
            if (rate_limit_allow('mail:' . $email)) {
                send_verification_mail($user, $hash);
            }
            $_SESSION['pending_email'] = $email;
            $_SESSION['pending_password_hash'] = $hash;
            redirect('/UI/Login/VerifyPending.php');
        }
    }
}

page_header('新規登録');
show_errors($errors);
?>
<form method="post">
    <?= csrf_field() ?>
    <label for="email">メールアドレス</label>
    <input type="email" id="email" name="email" value="<?= h($email) ?>" autocomplete="username" required autofocus>
    <label for="display_name">表示名（<?= DISPLAY_NAME_MAX_LENGTH ?>文字まで）</label>
    <input type="text" id="display_name" name="display_name" value="<?= h($displayName) ?>" maxlength="<?= DISPLAY_NAME_MAX_LENGTH ?>" autocomplete="nickname" required>
    <label for="password">パスワード（<?= PASSWORD_MIN_LENGTH ?>文字以上）</label>
    <input type="password" id="password" name="password" minlength="<?= PASSWORD_MIN_LENGTH ?>" autocomplete="new-password" required>
    <label for="password_confirm">パスワード（確認）</label>
    <input type="password" id="password_confirm" name="password_confirm" minlength="<?= PASSWORD_MIN_LENGTH ?>" autocomplete="new-password" required>
    <button type="submit" class="primary">登録する</button>
</form>
<p class="links"><a href="/UI/Login/Login.php">ログイン画面へ戻る</a></p>
<?php
page_footer();
