<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/transfer.php';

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
    <link rel="stylesheet" href="./transfer.css?v=8">
    <script src="/js/glass.js?v=1"></script>
    <script src="/js/api.js?v=5" data-screen="<?= $screen ?>" defer></script>
    <script src="./transfer.js?v=9" type="module"></script>
</head>
<body>
<main>
    <h1><?= $receiving ? '受け取る' : '転送' ?></h1>
    <p id="transfer-message" role="status" aria-live="polite" hidden></p>
    <?php if ($receiving): ?>
        <section class="panel form">
            <h2>コードで受け取る</h2>
            <form id="receive-form" method="post">
                <label for="receive-code">共有コード</label>
                <input id="receive-code" name="code" type="text" maxlength="32" aria-describedby="receive-hint"
                       autocapitalize="none" autocomplete="off" spellcheck="false" required>
                <p class="hint" id="receive-hint">送る人の画面に出ている10文字です。ハイフンは省いてもかまいません。</p>
                <button type="submit" class="primary go">内容を確認</button>
            </form>
            <!-- 画面の切り替えは Home がする -->
            <p class="hint">自分のものを預けるときは<button type="button" class="plain" data-open-screen="transfer">預ける画面へ</button></p>
        </section>
        <section id="received-item" class="panel box" aria-label="受け取った内容" hidden></section>
    <?php else: ?>
        <section class="panel form">
            <h2>何を預けますか</h2>
            <form id="save-form" method="post" enctype="multipart/form-data">
                <fieldset id="save-fields">
                    <div class="segments" role="radiogroup" aria-label="預ける種類">
                        <label><input type="radio" name="kind" value="text" checked>文章</label>
                        <label><input type="radio" name="kind" value="file">ファイル</label>
                    </div>
                    <div id="text-fields">
                        <textarea id="transfer-text" name="text" rows="7" maxlength="<?= TRANSFER_MAX_TEXT_LENGTH ?>" aria-label="預ける文章" required></textarea>
                    </div>
                    <div id="file-fields" hidden>
                        <input id="transfer-file" name="file" type="file" multiple aria-label="預けるファイル" aria-describedby="file-hint" accept=".<?= implode(',.', array_keys(TRANSFER_MIME_TYPES)) ?>" data-max-bytes="<?= TRANSFER_MAX_FILE_BYTES ?>" disabled>
                        <p class="hint" id="file-hint">複数まとめて選べます。枠の中へドラッグしても選べます。1ファイル<?= TRANSFER_MAX_FILE_BYTES / 1024 / 1024 ?> MiBまで。PDF、画像、TXT、Office文書、ZIPに対応。</p>
                    </div>
                    <button type="submit" class="primary go">預ける</button>
                </fieldset>
            </form>
            <p class="hint">コードをもらった人は<button type="button" class="plain" data-open-screen="receive">受け取る画面へ</button></p>
        </section>
        <section class="panel box" aria-labelledby="box-heading">
            <h2 id="box-heading">預けてあるもの</h2>
            <p id="box-empty" class="hint" hidden>まだ何もありません。文章かファイルを預けると、ここに並びます。</p>
            <div id="bundle-bar" class="bundle" hidden>
                <button type="button" id="bundle-share" disabled>選んだものを1つのコードにする</button>
                <p class="hint" id="bundle-hint">2件以上にチェックを入れると、1つのコードでまとめて渡せます。</p>
            </div>
            <ul id="transfer-items" class="items"></ul>
        </section>
        <dialog id="share-dialog" aria-labelledby="share-heading">
            <h2 id="share-heading">共有コード</h2>
            <input id="share-code" aria-labelledby="share-heading" readonly>
            <p id="share-expiry" class="hint"></p>
            <img id="share-qr" width="200" height="200" alt="受取ページを開くQRコード">
            <p class="hint">スマートフォンでQRを読み取るか、受け取る画面でコードを入力します。受け取る人にはログインが必要です。</p>
            <div class="actions">
                <button type="button" id="copy-share-code">コードをコピー</button>
                <button type="button" id="copy-share-url">リンクをコピー</button>
                <form method="dialog"><button type="submit" class="plain">閉じる</button></form>
            </div>
            <p id="share-message" role="status" class="hint"></p>
        </dialog>
    <?php endif; ?>
</main>
</body>
</html>
