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
  <script src="./Home.js?v=3" defer></script>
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
<link rel="stylesheet" href="./../../css/Home.css">
<script src="./Home.js?v=3" defer></script>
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
    <button data-screen="timetable" data-src="./../TimeTable/timetable.html?v=4">時間割</button>
    <button data-screen="relax" data-src="./../Relux/relax.html">休憩</button>
    <button data-screen="transfer" data-src="../Data_Transfer/transfer.php">転送</button>
    <button hidden data-screen="receive" data-src="../Data_Transfer/transfer.php?view=receive">共有受取</button>
    <!-- data-reload：開くたびに読み直す（時間割で足した年度を、設定の選択肢に出すため） -->
    <button data-screen="settings" data-reload data-src="../Setting/settings.php">設定</button>
  </nav>

  <div id="content">
    <div id="home">
      <h2>Home</h2>
      <p>利用する機能を選択してください。</p>
    </div>
  </div>
</main>
</body>
</html>