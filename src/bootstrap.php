<?php

declare(strict_types=1);

// すべてのPHPページの先頭で読み込む共通処理

require_once __DIR__ . '/env.php';

// 日付をサーバーで扱うときに UTC にならないよう、日本時間に固定する（L2）
date_default_timezone_set('Asia/Tokyo');

const SESSION_IDLE_SECONDS = 2 * 60 * 60; // 無操作2時間でログアウト

function start_session(): void
{
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', (string) SESSION_IDLE_SECONDS);
    session_name('zemi_session');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => env('APP_ENV') === 'production',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

// 想定外のエラーは内容を画面に出さず、サーバーのログに出力する。
set_exception_handler(function (Throwable $e): void {
    error_log((string) $e);
    http_response_code(500);
    exit('エラーが発生しました。時間をおいてもう一度お試しください。');
});

// 静的な .html にも同じヘッダーを付ける必要がある。Render では docker/apache.conf、
// 手元の php -S では bin/router.php が付ける（M2）。値を変えるときは 3 か所をそろえる。
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN'); // 古いブラウザ向け
header("Content-Security-Policy: frame-ancestors 'self'"); // 自分の Home 以外の iframe に入れさせない
header('Referrer-Policy: no-referrer'); // URL内のトークンを外部へ渡さない
header('Cache-Control: no-store');

start_session();

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/csrf.php';
require_once __DIR__ . '/api.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/mailer.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/view.php';
