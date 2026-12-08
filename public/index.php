<?php
declare(strict_types=1);

// 入口の転送にも、他の PHP（src/bootstrap.php）と同じ保護ヘッダーを付ける
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header("Content-Security-Policy: frame-ancestors 'self'");
header('Referrer-Policy: no-referrer');
header('Location: /UI/Home/index.php', true, 302);
