<?php
declare(strict_types=1);

// sql/ の中のファイルを名前順に実行する： php bin/migrate.php
// 端末から実行すると接続先を表示して確認を求める。端末でない（自動で実行する）ときだけ --yes で確認を省ける。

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
if (!preg_match('#^postgres(?:ql)?://#i', $url) || !is_array($target) || !isset($target['host'], $target['path'])
    || trim($target['path'], '/') === '') {
    stop('DATABASE_URL は postgresql://ユーザー:パスワード@ホスト/DB名 の形で渡してください。中止しました');
}
// Neon のプール接続（ホスト名に -pooler が入る）では、SET lock_timeout が次の SQL に引き継がれる保証がない
if (str_contains($target['host'], '-pooler')) {
    stop('プール接続（-pooler）ではなく、Neon の直接接続の接続文字列を使ってください。中止しました');
}

// 実際に接続するポートも表示する（ホストと DB 名が同じでポートだけ違う接続先を見分けるため）
echo '接続先: ' . $target['host'] . ':' . ($target['port'] ?? 5432) . $target['path'] . PHP_EOL;
if (stream_isatty(STDIN)) {
    // 端末からは --yes があっても必ず聞く
    echo 'この DB に実行しますか？ [y/N]: ';
    if (strtolower(trim((string) fgets(STDIN))) !== 'y') {
        stop('中止しました');
    }
} elseif (in_array('--yes', $argv, true)) {
    echo '--yes が指定されたので、確認せずに実行します' . PHP_EOL;
} else {
    stop('確認できないので中止しました。端末から実行するか、--yes を付けてください');
}

// 公開中のアプリがテーブルを使っている間に実行しても、ロック待ちで長く止めないようにする。
// 5 秒待ってもロックが取れなければ失敗させ、時間をおいてやり直す
db()->exec("SET lock_timeout = '5s'");

foreach (glob(__DIR__ . '/../sql/*.sql') as $file) {
    db()->exec(file_get_contents($file));
    echo '実行しました: ' . basename($file) . PHP_EOL;
}
