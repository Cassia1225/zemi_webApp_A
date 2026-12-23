<?php
declare(strict_types=1);

// S11 設定。どのフォームを送ったかは、隠した項目 action で見分ける

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/timetable.php';

/** 保存できたことを伝えて開き直す（再読み込みで2回送られないように） */
function saved(string $message): never
{
    flash($message);
    redirect('/UI/Setting/settings.php');
}

$user = require_login_in_home('settings');
$userId = (int) $user['id'];
$years = timetable_years(db(), $userId);
$current = timetable_current($user, $years);
$displayName = $user['display_name'];
$errors = [];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_csrf();
    switch (post_string('action')) {
        case 'name':
            $displayName = mb_trim(post_string('display_name')); // 全角の空白も除く
            if ($displayName === '' || mb_strlen($displayName) > 20) {
                $errors[] = '表示名は1〜20文字で入力してください';
                break;
            }
            db()->prepare('UPDATE users SET display_name = ? WHERE id = ?')->execute([$displayName, $userId]);
            saved('表示名を変更しました。上の名前は、ページを開き直すと変わります');

        case 'term':
            $year = (int) post_string('year');
            $quarter = (int) post_string('quarter');
            if (!in_array($year, array_column($years, 'year'), true) || $quarter < 1 || $quarter > 4) {
                $errors[] = '今の年度とクォーターを選んでください';
                break;
            }
            db()->prepare('UPDATE users SET current_year = ?, current_quarter = ? WHERE id = ?')
                ->execute([$year, $quarter, $userId]);
            saved('今の年度とクォーターを保存しました');

        case 'pomodoro':
            $start = post_string('start');
            if (!in_array($start, ['manual', 'auto'], true)) {
                $errors[] = 'ポモドーロの始め方を選んでください';
                break;
            }
            db()->prepare('UPDATE users SET pomodoro_auto_start = ? WHERE id = ?')
                ->execute([$start === 'auto' ? 'true' : 'false', $userId]);
            saved('ポモドーロの始め方を保存しました');

        case 'password':
            $password = post_string('password');
            $problem = current_password_problem($user, post_string('current_password'))
                ?? password_problem($password, post_string('password_confirm'));
            if ($problem === null && !change_password($user, $password)) {
                $problem = '別の画面でパスワードが変更されました。ログインし直してください';
            }
            if ($problem !== null) {
                $errors[] = $problem;
                break;
            }
            saved('パスワードを変更しました');

        default:
            $errors[] = '対応していない操作です';
    }
}

page_header('設定', '/css/Setting.css');
show_errors($errors);
?>
<script src="/js/api.js?v=5" data-screen="settings"></script>
<form method="post">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="name">
    <label for="display_name">表示名（20文字まで。時間割を送った相手に見えます）</label>
    <input type="text" id="display_name" name="display_name" value="<?= h($displayName) ?>" maxlength="20" autocomplete="nickname" required>
    <button type="submit">表示名を保存</button>
</form>

<section>
    <h2>今の年度とクォーター</h2>
    <?php if ($years === []): ?>
        <p class="hint">時間割に講義を登録すると、ここで選べます。</p>
    <?php else: ?>
        <p class="hint">時間割を開いたときに、最初に出す場所です。</p>
        <form method="post">
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="term">
            <label for="year">年度</label>
            <select id="year" name="year" required>
                <?php if ($current === null): ?>
                    <option value="">選んでください</option>
                <?php endif; ?>
                <?php foreach ($years as ['year' => $year, 'name' => $name]): ?>
                    <option value="<?= $year ?>" <?= $year === ($current['year'] ?? null) ? 'selected' : '' ?>><?= h($name !== '' ? $name : $year . '年度') ?></option>
                <?php endforeach; ?>
            </select>
            <label for="quarter">クォーター</label>
            <select id="quarter" name="quarter" required>
                <?php if ($current === null): ?>
                    <option value="">選んでください</option>
                <?php endif; ?>
                <?php foreach ([1, 2, 3, 4] as $quarter): ?>
                    <option value="<?= $quarter ?>" <?= $quarter === ($current['quarter'] ?? null) ? 'selected' : '' ?>><?= $quarter ?>Q</option>
                <?php endforeach; ?>
            </select>
            <button type="submit">年度とクォーターを保存</button>
        </form>
    <?php endif; ?>
</section>

<section>
    <h2>ポモドーロ</h2>
    <form method="post">
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="pomodoro">
        <label for="start">作業と休憩の、次の区間の始め方</label>
        <select id="start" name="start">
            <option value="manual">手動（ボタンを押して始める）</option>
            <option value="auto" <?= $user['pomodoro_auto_start'] ? 'selected' : '' ?>>自動（続けて始まる）</option>
        </select>
        <button type="submit">始め方を保存</button>
    </form>
</section>

<section>
    <h2>パスワードの変更</h2>
    <p class="hint">変えると、ほかの端末のログインが切れます。</p>
    <form method="post">
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="password">
        <label for="current_password">今のパスワード</label>
        <input type="password" id="current_password" name="current_password" autocomplete="current-password" required>
        <label for="password">新しいパスワード（8文字以上）</label>
        <input type="password" id="password" name="password" minlength="8" autocomplete="new-password" required>
        <label for="password_confirm">新しいパスワード（確認）</label>
        <input type="password" id="password_confirm" name="password_confirm" minlength="8" autocomplete="new-password" required>
        <button type="submit">パスワードを変更</button>
    </form>
</section>

<section>
    <h2>アカウント</h2>
    <dl class="info">
        <dt>シェアID（時間割を送ってもらう相手に伝えるID）</dt>
        <dd><strong><?= h($user['public_share_id']) ?></strong></dd>
        <dt>メールアドレス</dt>
        <dd><?= h($user['email']) ?></dd>
    </dl>
    <!-- iframe の中ではなく、画面全体をログイン画面に戻す -->
    <form action="/UI/Login/Logout.php" method="post" target="_top">
        <?= csrf_field() ?>
        <button type="submit">ログアウト</button>
    </form>
    <p class="links"><a href="./delete.php">アカウントを削除</a></p>
</section>
<?php
page_footer();
