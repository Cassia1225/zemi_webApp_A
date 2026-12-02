<?php
declare(strict_types=1);

// sql/ の中のファイルを名前順に実行する： php bin/migrate.php
// 実行したファイル名は schema_migrations に記録し、次からは新しいファイルだけを実行する。
// 記録がない DB（この仕組みより前に作ったもの）では全部をもう一度実行するので、
// SQL は何度実行しても同じ結果になる書き方にしておく（README 参照）。

require __DIR__ . '/../src/env.php';
require __DIR__ . '/../src/db.php';

$pdo = db();
$pdo->exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (
        filename   text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
    )'
);
$applied = array_flip($pdo->query('SELECT filename FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN));
$record = $pdo->prepare('INSERT INTO schema_migrations (filename) VALUES (?) ON CONFLICT DO NOTHING');

$files = glob(__DIR__ . '/../sql/*.sql');
sort($files, SORT_STRING);
$count = 0;
foreach ($files as $file) {
    $name = basename($file);
    if (isset($applied[$name])) {
        continue;
    }
    $pdo->exec(file_get_contents($file));
    $record->execute([$name]);
    echo '実行しました: ' . $name . PHP_EOL;
    $count++;
}
echo $count === 0 ? "新しい SQL はありません\n" : "{$count} 件を実行しました\n";
