<?php
declare(strict_types=1);

// sql/ の中のファイルを名前順に実行する： php bin/migrate.php
// 実行したファイル名は schema_migrations に記録し、次からは新しいファイルだけを実行する。
// 記録がない DB（この仕組みより前に作ったもの）では全部をもう一度実行するので、
// SQL は何度実行しても同じ結果になる書き方にしておく（README 参照）。
// 端末から実行すると接続先を表示して確認を求める。自動で実行するときだけ --yes を付ける。

require __DIR__ . '/../src/env.php';
require __DIR__ . '/../src/db.php';

function stop(string $message): never
{
    fwrite(STDERR, $message . PHP_EOL);
    exit(1);
}

// .env は環境変数より優先される。別の値を渡したつもりで .env の DB に実行してしまうのを防ぐ
$fromProcess = getenv('DATABASE_URL');
if (is_string($fromProcess) && $fromProcess !== '' && $fromProcess !== env('DATABASE_URL')) {
    stop('.env の DATABASE_URL が、渡した接続文字列より優先されます。.env のないフォルダで実行してください。中止しました');
}

// 接続先の表示には、正しい形の URL から取り出したホスト名と DB 名だけを使う（パスワードを画面に出さない）
$url = env('DATABASE_URL');
$target = parse_url($url);
if (!preg_match('#^postgres(?:ql)?://#i', $url) || !is_array($target) || !isset($target['host'], $target['path'])) {
    stop('DATABASE_URL は postgresql://ユーザー:パスワード@ホスト/DB名 の形で渡してください。中止しました');
}
// Neon のプール接続（ホスト名に -pooler が入る）では、SET lock_timeout が次の SQL に引き継がれる保証がない
if (str_contains($target['host'], '-pooler')) {
    stop('プール接続（-pooler）ではなく、Neon の直接接続の接続文字列を使ってください。中止しました');
}

echo '接続先: ' . $target['host'] . $target['path'] . PHP_EOL;
if (in_array('--yes', $argv, true)) {
    echo '--yes が指定されたので、確認せずに実行します' . PHP_EOL;
} elseif (stream_isatty(STDIN)) {
    echo 'この DB に実行しますか？ [y/N]: ';
    if (strtolower(trim((string) fgets(STDIN))) !== 'y') {
        stop('中止しました');
    }
} else {
    stop('確認できないので中止しました。端末から実行するか、--yes を付けてください');
}

// 公開中のアプリがテーブルを使っている間に実行しても、ロック待ちで長く止めないようにする。
// 5 秒待ってもロックが取れなければ失敗させ、時間をおいてやり直す
$pdo = db();
$pdo->exec("SET lock_timeout = '5s'");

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
