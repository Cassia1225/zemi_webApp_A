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
<link rel="stylesheet" href="./../../css/Home.css?v=3">
<script src="/js/api.js?v=3" defer></script>
<script src="./Home.js?v=4" defer></script>
<link rel="stylesheet" href="/css/glass.css?v=1">
<script src="/js/glass.js?v=1"></script>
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
    <button><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5.5v-5.5h-5V20H4z"/></svg>Home</button>
    <!-- 時間割の HTML・JS を変えたら ?v= を上げる（古いキャッシュを使わせない） -->
    <button data-screen="timetable" data-src="./../TimeTable/timetable.html?v=5"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4zM4 10h16M9.3 10v10M14.7 10v10M8 3v3M16 3v3"/></svg>時間割</button>
    <button data-screen="relax" data-src="./../Relux/relax.html?v=2"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10.5h1.5a2.3 2.3 0 0 1 0 4.6H17M9 3v3M13 3v3"/></svg>休憩</button>
    <button data-screen="transfer" data-src="../Data_Transfer/transfer.php"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM5 12h14M9 7.5h6M9 16.5h6"/></svg>転送</button>
    <button hidden data-screen="receive" data-src="../Data_Transfer/transfer.php?view=receive">共有受取</button>
    <!-- data-reload：開くたびに読み直す（時間割で足した年度を、設定の選択肢に出すため） -->
    <button data-screen="settings" data-reload data-src="../Setting/settings.php"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M18 7h2M4 17h2M11 17h9M15.5 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5M8.5 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5"/></svg>設定</button>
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
          <div class="buttons">
            <button type="button" id="go-rest" class="main">5分休む</button>
            <button type="button" data-open="relax">休憩を開く</button>
          </div>
        </div>
      </section>

      <section class="items">
        <h2>もうすぐ消える預けもの</h2>
        <ul id="items"></ul>
        <p id="items-note"></p>
        <div class="buttons"><button type="button" id="go-text">文章を預ける</button></div>
      </section>
    </div>
  </div>
</main>
</body>
</html>