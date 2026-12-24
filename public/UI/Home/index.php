<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';

$user = current_user();
if ($user === null):
    // リダイレクトの前にブラウザが共有リンクのフラグメントを受け取れるようにする。
?>
<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>ログイン | 学生サポートアプリ</title>
  <script src="./Home.js?v=4" defer></script>
</head>
<body data-login-required>
  <a href="/UI/Login/Login.php">ログインへ進む</a>
</body>
</html>
<?php
    exit;
endif;
?>
<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>学生サポートアプリ</title>
<link rel="stylesheet" href="./../../css/Home.css?v=2">
<script src="/js/api.js?v=3" defer></script>
<script src="./Home.js?v=4" defer></script>
</head>
<body>

<header>
  <span>学生サポートアプリ</span>
  <form class="account" action="/UI/Login/Logout.php" method="post">
    <span><?= h($user['display_name']) ?> さん</span>
    <?= csrf_field() ?>
    <button type="submit">ログアウト</button>
  </form>
</header>

<main>
  <nav>
    <button>Home</button>
    <!-- 時間割の HTML・JS を変えたら ?v= を上げる（古いキャッシュを使わせない） -->
    <button data-screen="timetable" data-src="./../TimeTable/timetable.html?v=5">時間割</button>
    <button data-screen="relax" data-src="./../Relux/relax.html?v=2">休憩</button>
    <button data-screen="transfer" data-src="../Data_Transfer/transfer.php">転送</button>
    <button hidden data-screen="receive" data-src="../Data_Transfer/transfer.php?view=receive">共有受取</button>
    <!-- data-reload：開くたびに読み直す（時間割で足した年度を、設定の選択肢に出すため） -->
    <button data-screen="settings" data-reload data-src="../Setting/settings.php">設定</button>
  </nav>

  <div id="content">
    <!-- 中身は Home.js が入れる -->
    <div id="home">
      <div class="date">
        <h1 id="today"></h1>
        <p id="class-status">読み込んでいます…</p>
      </div>

      <section class="classes" aria-label="今日の授業">
        <ol id="classes"></ol>
        <div id="class-guide" class="guide" hidden>
          <p>設定で今の年度とクォーターを選ぶと、今日の授業が出ます。</p>
          <button type="button" data-open="settings">設定を開く</button>
        </div>
        <button type="button" id="class-retry" class="retry" hidden>もう一度読み込む</button>
      </section>

      <section class="timer">
        <h2>休憩タイマー</h2>
        <div id="timer-on" hidden>
          <div class="ring" id="timer-ring"><span id="timer-left" role="timer"></span></div>
          <div class="buttons">
            <button type="button" id="timer-toggle" class="main"></button>
            <button type="button" data-open="relax">休憩を開く</button>
          </div>
        </div>
        <div id="timer-idle">
          <p id="timer-off">動いていません</p>
          <button type="button" data-open="relax">休憩を開く</button>
        </div>
      </section>

      <section class="items">
        <h2>もうすぐ消える預けもの</h2>
        <ul id="items"></ul>
        <p id="items-note"></p>
      </section>

      <div class="go">
        <button type="button" id="go-text" class="main">文章を預ける</button>
        <button type="button" id="go-rest">5分休む</button>
      </div>
    </div>
  </div>
</main>
</body>
</html>