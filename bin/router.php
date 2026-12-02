<?php
declare(strict_types=1);

// 手元の開発サーバー用：php -S localhost:8000 -t public bin/router.php
// 静的な .html や .js にも、PHP の画面と同じ保護ヘッダーを付ける（M2）。
// Render（Docker）では docker/apache.conf が同じことをする。値を変えるときは src/bootstrap.php とそろえる。
//
// 組み込みサーバーは、ルーターが false を返すと header() で付けた値を捨てる。
// そのため静的ファイルはここで返し、.php だけを組み込みサーバーに任せる。

const STATIC_TYPES = [
    'html' => 'text/html; charset=utf-8',
    'css' => 'text/css; charset=utf-8',
    'js' => 'text/javascript; charset=utf-8',
    'json' => 'application/json',
    'txt' => 'text/plain; charset=utf-8',
    'svg' => 'image/svg+xml',
    'png' => 'image/png',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'gif' => 'image/gif',
    'webp' => 'image/webp',
    'ico' => 'image/x-icon',
    'mp3' => 'audio/mpeg',
    'woff2' => 'font/woff2',
];

$path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
$public = realpath(__DIR__ . '/../public');
$file = realpath($public . $path);
$extension = strtolower(pathinfo((string) $file, PATHINFO_EXTENSION));

// public/ の外や、.php・未知の種類のファイルは組み込みサーバーに任せる（.php は実行され、bootstrap.php がヘッダーを付ける）
if ($file === false || !is_file($file) || !str_starts_with($file, $public . DIRECTORY_SEPARATOR)
    || !isset(STATIC_TYPES[$extension])) {
    return false;
}

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header("Content-Security-Policy: frame-ancestors 'self'");
header('Referrer-Policy: no-referrer');
header('Content-Type: ' . STATIC_TYPES[$extension]);
header('Content-Length: ' . filesize($file));
readfile($file);
return true;
