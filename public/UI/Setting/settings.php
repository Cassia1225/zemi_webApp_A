<?php
declare(strict_types=1);

// S11 設定（発表版の範囲：表示名の変更、共有用IDの表示、ログアウト）
// パスワード変更・年度とQの切替・ポモドーロの設定・アカウント削除は後で追加する（設計書 S11）

require __DIR__ . '/../../../src/bootstrap.php';

$user = require_login();
$errors = [];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_csrf();
    $displayName = trim(post_string('display_name'));
    if ($displayName === '' || mb_strlen($displayName) > 20) {
        $errors[] = '表示名は1〜20文字で入力してください';
    } else {
        db()->prepare('UPDATE users SET display_name = ? WHERE id = ?')->execute([$displayName, $user['id']]);
        flash('表示名を変更しました。上の名前はページを開き直すと変わります');
        redirect('/UI/Setting/settings.php');
    }
}

page_header('設定');
show_errors($errors);
?>
<form method="post">
    <?= csrf_field() ?>
    <label for="display_name">表示名（20文字まで。時間割を共有した相手に見えます）</label>
    <input type="text" id="display_name" name="display_name" value="<?= h($user['display_name']) ?>" maxlength="20" required>
    <button type="submit">表示名を保存</button>
</form>

<p>時間割の共有用ID（相手に伝えるID）：<strong><?= h($user['public_share_id']) ?></strong></p>
<p>メールアドレス：<?= h($user['email']) ?></p>

<!-- iframe の中ではなく、画面全体をログイン画面に戻す -->
<form action="/UI/Login/Logout.php" method="post" target="_top">
    <?= csrf_field() ?>
    <button type="submit">ログアウト</button>
</form>
<script src="/js/api.js" data-screen="settings"></script>
<?php
page_footer();
