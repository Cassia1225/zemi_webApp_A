<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';

$receiving = ($_GET['view'] ?? '') === 'receive';
$screen = $receiving ? 'receive' : 'transfer';
require_login_in_home($screen);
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
    <link rel="stylesheet" href="/css/parts.css?v=1">
    <link rel="stylesheet" href="./transfer.css?v=3">
    <script src="/js/api.js?v=5" data-screen="<?= $screen ?>" defer></script>
    <script src="./transfer.js?v=4" defer></script>
</head>
<body>
<main>
    <header class="page-heading">
        <h1><?= $receiving ? '共有を受け取る' : 'データ転送' ?></h1>
        <!-- 今の画面は文字だけ、もう一方はボタン。画面の切り替えは Home がする -->
        <div class="tabs">
            <?php if ($receiving): ?>
                <button type="button" data-open-screen="transfer">預ける</button>
                <span aria-current="page">受け取る</span>
            <?php else: ?>
                <span aria-current="page">預ける</span>
                <button type="button" data-open-screen="receive">受け取る</button>
            <?php endif; ?>
        </div>
    </header>

    <p id="transfer-message" role="status" aria-live="polite" hidden></p>
    <?php if ($receiving): ?>
        <form id="receive-form" method="post">
            <label for="receive-code">共有コード</label>
            <p class="hint" id="receive-hint">送る人の画面に出ている10文字です。ハイフンは省いてもかまいません。</p>
            <div class="code-fields">
                <input id="receive-code" name="code" type="text" maxlength="32" aria-describedby="receive-hint"
                       autocapitalize="none" autocomplete="off" spellcheck="false" required>
                <button type="submit">内容を確認</button>
            </div>
        </form>
        <section id="received-item" aria-label="受け取った内容" hidden></section>
    <?php else: ?>
        <div class="columns">
            <section aria-labelledby="save-heading">
                <h2 id="save-heading">共有ボックスに保存</h2>
                <form id="save-form" method="post" enctype="multipart/form-data">
                    <fieldset id="save-fields">
                        <div class="segments" role="radiogroup" aria-label="保存する種類">
                            <label><input type="radio" name="kind" value="text" checked>文章</label>
                            <label><input type="radio" name="kind" value="file">ファイル</label>
                        </div>
                        <div id="text-fields">
                            <label for="transfer-text">保存する文章</label>
                            <textarea id="transfer-text" name="text" rows="8" maxlength="20000" required></textarea>
                        </div>
                        <div id="file-fields" hidden>
                            <label for="transfer-file">ファイル（ここへドラッグしても選べます）</label>
                            <input id="transfer-file" name="file" type="file" aria-describedby="file-hint" accept=".pdf,.png,.jpeg,.jpg,.gif,.txt,.docx,.xlsx,.pptx,.zip" disabled>
                            <p class="hint" id="file-hint">1ファイル20 MiBまで。PDF、画像、TXT、Office文書、ZIPに対応。</p>
                        </div>
                        <button type="submit">保存する</button>
                    </fieldset>
                </form>
            </section>
            <section aria-labelledby="box-heading">
                <h2 id="box-heading">自分の共有ボックス</h2>
                <p id="box-empty" class="hint" hidden>まだ保存した内容はありません。文章かファイルを保存すると、ここに並びます。</p>
                <ul id="transfer-items" class="items"></ul>
            </section>
        </div>
        <dialog id="share-dialog" aria-labelledby="share-heading">
            <h2 id="share-heading">共有コード</h2>
            <p class="hint">スマートフォンでQRを読み取るか、受け取る画面でコードを入力します。受け取る人にはログインが必要です。</p>
            <img id="share-qr" width="216" height="216" alt="受取ページを開くQRコード">
            <div class="stub">
                <label for="share-code">コード</label>
                <input id="share-code" readonly>
                <p id="share-expiry" class="hint"></p>
            </div>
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
