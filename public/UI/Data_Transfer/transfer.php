<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';

$receiving = ($_GET['view'] ?? '') === 'receive';
$screen = $receiving ? 'receive' : 'transfer';
if (current_user() === null):
    // この画面は Home の iframe で開く。ここでリダイレクトすると iframe の中にログイン画面が出て、
    // ログイン後に Home が二重になるため、画面全体を移す。
    $login = '/UI/Login/Login.php?next=' . $screen;
?>
<!doctype html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <title>ログイン</title>
    <script>window.top.location.replace(<?= json_encode($login, JSON_UNESCAPED_SLASHES) ?>);</script>
</head>
<body>
    <a href="<?= h($login) ?>" target="_top">ログインへ進む</a>
</body>
</html>
<?php
    exit;
endif;
$csrf = csrf_token();
api_release_session();
?>
<!doctype html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="<?= h($csrf) ?>">
    <title><?= $receiving ? '共有を受け取る' : 'データ転送' ?></title>
    <link rel="stylesheet" href="./transfer.css?v=2">
    <script src="/js/api.js?v=5" data-screen="<?= $screen ?>" defer></script>
    <script src="./transfer.js?v=3" defer></script>
</head>
<body>
<main>
    <header class="page-heading">
        <h1><?= $receiving ? '共有を受け取る' : 'データ転送' ?></h1>
        <button type="button" class="secondary" data-open-screen="<?= $receiving ? 'transfer' : 'receive' ?>">
            <?= $receiving ? '共有ボックスへ' : '共有を受け取る' ?>
        </button>
    </header>

    <p id="transfer-message" role="status" aria-live="polite" hidden></p>
    <?php if ($receiving): ?>
        <form id="receive-form" method="post">
            <label for="receive-code">共有コード</label>
            <div class="inline-fields">
                <input id="receive-code" name="code" type="text" placeholder="abcde-fghjk" maxlength="32"
                       autocapitalize="none" autocomplete="off" spellcheck="false" required>
                <button type="submit">確認する</button>
            </div>
        </form>
        <section id="received-item" aria-label="受け取った内容" hidden></section>
    <?php else: ?>
        <section aria-labelledby="save-heading">
            <h2 id="save-heading">共有ボックスに保存</h2>
            <form id="save-form" method="post" enctype="multipart/form-data">
                <fieldset id="save-fields">
                    <legend>保存する種類</legend>
                    <label class="choice"><input type="radio" name="kind" value="text" checked>文章</label>
                    <label class="choice"><input type="radio" name="kind" value="file">ファイル</label>
                    <div id="text-fields">
                        <label for="transfer-text">文章</label>
                        <textarea id="transfer-text" name="text" rows="5" maxlength="20000" required></textarea>
                    </div>
                    <div id="file-fields" hidden>
                        <label for="transfer-file">ファイル</label>
                        <input id="transfer-file" name="file" type="file" accept=".pdf,.png,.jpeg,.jpg,.gif,.txt,.docx,.xlsx,.pptx,.zip" disabled>
                        <p class="hint">1ファイル20 MiBまで。PDF、画像、TXT、Office文書、ZIPに対応。</p>
                    </div>
                    <button type="submit">保存する</button>
                </fieldset>
            </form>
        </section>
        <section aria-labelledby="box-heading">
            <h2 id="box-heading">自分の共有ボックス</h2>
            <p id="box-empty" class="hint" hidden>まだ保存した内容はありません。</p>
            <ul id="transfer-items" class="items"></ul>
        </section>
        <dialog id="share-dialog" aria-labelledby="share-heading">
            <h2 id="share-heading">QR・共有コード</h2>
            <p>受け取る人にはログインが必要です。</p>
            <img id="share-qr" width="216" height="216" alt="受取ページを開くQRコード">
            <label for="share-code">共有コード</label>
            <input id="share-code" readonly>
            <p id="share-expiry" class="hint"></p>
            <div class="actions">
                <button type="button" class="secondary" id="copy-share-code">コードをコピー</button>
                <button type="button" class="secondary" id="copy-share-url">リンクをコピー</button>
                <form method="dialog"><button type="submit">閉じる</button></form>
            </div>
            <p id="share-message" role="status" class="hint"></p>
        </dialog>
    <?php endif; ?>
</main>
</body>
</html>
