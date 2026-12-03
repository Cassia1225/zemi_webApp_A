<?php
declare(strict_types=1);

// sql/ の中のファイルを名前順に実行する： php bin/migrate.php

require __DIR__ . '/../src/env.php';
require __DIR__ . '/../src/db.php';

// 開発用と公開用を取り違えないよう、実行前に接続先を表示して確かめてもらう。
// 端末から実行したときだけ聞く（自動実行では聞かない）
$target = parse_url(env('DATABASE_URL'));
$label = ($target['host'] ?? '?') . ($target['path'] ?? '');
echo '接続先: ' . $label . PHP_EOL;
if (stream_isatty(STDIN)) {
    echo 'この DB に実行しますか？ [y/N]: ';
    if (strtolower(trim((string) fgets(STDIN))) !== 'y') {
        echo '中止しました' . PHP_EOL;
        exit(1);
    }
}

// 公開中のアプリがテーブルを使っている間に実行しても、ロック待ちで長く止めないようにする。
// 5 秒待ってもロックが取れなければ失敗させ、時間をおいてやり直す
db()->exec("SET lock_timeout = '5s'");

foreach (glob(__DIR__ . '/../sql/*.sql') as $file) {
    db()->exec(file_get_contents($file));
    echo '実行しました: ' . basename($file) . PHP_EOL;
}
