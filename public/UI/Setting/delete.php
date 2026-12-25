<?php
declare(strict_types=1);

// S11-2 アカウント削除の確認

require __DIR__ . '/../../../src/bootstrap.php';

$user = require_login_in_home('settings');
$errors = [];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_csrf();
    $problem = current_password_problem($user, post_string('current_password'));
    if ($problem === null) {
        // 時間割・送受信・転送などの行は、外部キーの ON DELETE CASCADE で一緒に消える。
        // R2 のファイル本体は、行が消えた時点でだれも取り出せず、R2 の自動削除で消える
        db()->prepare('DELETE FROM users WHERE id = ?')->execute([$user['id']]);
        rate_limit_clear('password:' . $user['id']);
        logout_user();
        flash('アカウントを削除しました');
        redirect_top('/UI/Login/Login.php');
    }
    $errors[] = $problem;
}

page_header('アカウントを削除', '/css/parts.css', '/css/Setting.css');
show_errors($errors);
?>
<script src="<?= h(asset('/js/api.js')) ?>" data-screen="settings"></script>
<script src="<?= h(asset('/UI/Setting/settings.js')) ?>" defer></script>
<p>次のものがすべて消えます。元には戻せません。</p>
<ul>
    <li>アカウントと設定</li>
    <li>時間割、教室・講師</li>
    <li>送った時間割（相手の受信からも消えます）と、受け取った時間割</li>
    <li>データ転送に預けた文章・ファイルと、共有コード</li>
</ul>
<p class="hint">預けたファイルは、すぐにだれも取り出せなくなります。ファイルの本体は、預けてから9日ごろまでに自動で消えます。</p>
<form class="delete-form" method="post" data-confirm="本当に削除しますか?">
    <?= csrf_field() ?>
    <label for="current_password">今のパスワード</label>
    <input type="password" id="current_password" name="current_password" autocomplete="current-password" required>
    <button type="submit">アカウントを削除する</button>
</form>
<p class="links"><a href="./settings.php">設定に戻る</a></p>
<?php
page_footer();
