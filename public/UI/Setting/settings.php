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

/** 失敗したときのエラーを、送った設定の行の中に出す */
$showErrorsFor = static function (string $action) use ($errors): void {
    if (post_string('action') === $action) {
        show_errors($errors);
    }
};

page_header('設定', '/css/Setting.css?v=2');
if (!in_array(post_string('action'), ['name', 'term', 'pomodoro', 'password'], true)) {
    show_errors($errors);
}
?>
<script src="/js/api.js?v=5" data-screen="settings"></script>
<script src="./settings.js?v=1" defer></script>

<section class="group">
    <h2>プロフィール</h2>
    <div class="row">
        <div>
            <h3><label for="display_name">表示名</label></h3>
            <p class="hint" id="name-hint">20文字まで。時間割を送った相手に見えます。</p>
        </div>
        <form method="post">
            <?php $showErrorsFor('name'); ?>
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="name">
            <div class="inline">
                <input type="text" id="display_name" name="display_name" value="<?= h($displayName) ?>" maxlength="20" autocomplete="nickname" aria-describedby="name-hint" required>
                <button type="submit" class="secondary">表示名を保存</button>
            </div>
        </form>
    </div>
    <div class="row">
        <div>
            <h3>シェアID</h3>
            <p class="hint">時間割を送ってもらう相手に伝えるIDです。</p>
        </div>
        <div>
            <div class="inline">
                <p class="value share-id" id="share-id"><?= h($user['public_share_id']) ?></p>
                <button type="button" class="secondary" id="copy-share-id">コピー</button>
            </div>
            <p class="hint" id="copy-result" role="status"></p>
        </div>
    </div>
    <div class="row">
        <h3>メールアドレス</h3>
        <p class="value"><?= h($user['email']) ?></p>
    </div>
</section>

<section class="group">
    <h2>時間割とタイマー</h2>
    <div class="row">
        <div>
            <h3>今の年度とクォーター</h3>
            <p class="hint">時間割を開いたときに、最初に出す場所です。</p>
        </div>
        <?php if ($years === []): ?>
            <p class="hint">時間割に講義を登録すると、ここで選べます。</p>
        <?php else: ?>
            <form method="post">
                <?php $showErrorsFor('term'); ?>
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="term">
                <div class="field">
                    <label for="year">年度</label>
                    <select id="year" name="year" required>
                        <?php if ($current === null): ?>
                            <option value="">選んでください</option>
                        <?php endif; ?>
                        <?php foreach ($years as ['year' => $year, 'name' => $name]): ?>
                            <option value="<?= $year ?>" <?= $year === ($current['year'] ?? null) ? 'selected' : '' ?>><?= h($name !== '' ? $name : $year . '年度') ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <fieldset class="segments" aria-label="クォーター">
                    <?php foreach ([1, 2, 3, 4] as $quarter): ?>
                        <label><input type="radio" name="quarter" value="<?= $quarter ?>" <?= $quarter === ($current['quarter'] ?? null) ? 'checked' : '' ?> required><?= $quarter ?>Q</label>
                    <?php endforeach; ?>
                </fieldset>
                <button type="submit" class="secondary">年度とクォーターを保存</button>
            </form>
        <?php endif; ?>
    </div>
    <div class="row">
        <div>
            <h3>ポモドーロの始め方</h3>
            <p class="hint">作業と休憩が切り替わるときの動きです。自動にすると、次の区間が続けて始まります。</p>
        </div>
        <form method="post">
            <?php $showErrorsFor('pomodoro'); ?>
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="pomodoro">
            <fieldset class="segments" aria-label="ポモドーロの始め方">
                <label><input type="radio" name="start" value="manual" <?= $user['pomodoro_auto_start'] ? '' : 'checked' ?>>手動で始める</label>
                <label><input type="radio" name="start" value="auto" <?= $user['pomodoro_auto_start'] ? 'checked' : '' ?>>自動で始まる</label>
            </fieldset>
            <button type="submit" class="secondary">始め方を保存</button>
        </form>
    </div>
</section>

<section class="group">
    <h2>ログインとアカウント</h2>
    <div class="row">
        <div>
            <h3>パスワード</h3>
            <p class="hint">変えると、ほかの端末のログインが切れます。</p>
        </div>
        <details <?= post_string('action') === 'password' ? 'open' : '' ?>>
            <summary>パスワードを変更する</summary>
            <form method="post">
                <?php $showErrorsFor('password'); ?>
                <?= csrf_field() ?>
                <input type="hidden" name="action" value="password">
                <div class="field">
                    <label for="current_password">今のパスワード</label>
                    <input type="password" id="current_password" name="current_password" autocomplete="current-password" required>
                </div>
                <div class="field">
                    <label for="password">新しいパスワード（8文字以上）</label>
                    <input type="password" id="password" name="password" minlength="8" autocomplete="new-password" required>
                </div>
                <div class="field">
                    <label for="password_confirm">新しいパスワード（確認）</label>
                    <input type="password" id="password_confirm" name="password_confirm" minlength="8" autocomplete="new-password" required>
                </div>
                <div class="inline">
                    <button type="submit">パスワードを変更</button>
                    <button type="button" class="secondary" id="show-passwords" aria-pressed="false">文字を表示</button>
                </div>
            </form>
        </details>
    </div>
    <div class="row">
        <h3>ログアウト</h3>
        <!-- iframe の中ではなく、画面全体をログイン画面に戻す -->
        <form action="/UI/Login/Logout.php" method="post" target="_top">
            <?= csrf_field() ?>
            <button type="submit" class="secondary">ログアウト</button>
        </form>
    </div>
    <div class="row">
        <div>
            <h3>アカウントの削除</h3>
            <p class="hint">時間割や預けた内容もすべて消え、元に戻せません。</p>
        </div>
        <p class="value"><a class="danger-link" href="./delete.php">アカウントを削除</a></p>
    </div>
</section>
<?php
page_footer();
