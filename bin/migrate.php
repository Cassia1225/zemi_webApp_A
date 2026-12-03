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

// .env は環境変数より優先される。別の値を渡したつもりで .env の DB に実行してしまうのを防ぐ。
// 空の値を渡したとき（入力に失敗したときなど）も、.env があれば中止する
$fromProcess = getenv('DATABASE_URL');
if (is_string($fromProcess) && $fromProcess !== env('DATABASE_URL')) {
    stop('.env の DATABASE_URL が、渡した接続文字列より優先されます。.env のないフォルダで実行してください。中止しました');
}

// libpq は PGHOSTADDR などの環境変数があると、URL のホスト名と別の場所につないだり、PGOPTIONS で search_path（テーブルを探すスキーマ）を変えたりする。
// 表示した接続先と実際の接続先がずれないよう、これらが設定されていれば中止する
foreach (['PGHOSTADDR', 'PGHOST', 'PGPORT', 'PGDATABASE', 'PGOPTIONS', 'PGSERVICE', 'PGSERVICEFILE', 'PGSYSCONFDIR'] as $name) {
    if (getenv($name) !== false) {
        stop("環境変数 {$name} が設定されていると、表示と違う DB につながることがあります。unset {$name} してから実行してください。中止しました");
    }
}

// 接続先の表示には、db() が実際に使う値（db_config()）からホスト名・ポート・DB 名だけを出す（パスワードは出さない）
try {
    $target = db_config();
} catch (RuntimeException $e) {
    stop($e->getMessage() . '。中止しました');
}
// Neon のプール接続（ホスト名に -pooler が入る）では、SET lock_timeout が次の SQL に引き継がれる保証がない
if (str_contains($target['host'], '-pooler')) {
    stop('プール接続（-pooler）ではなく、Neon の直接接続の接続文字列を使ってください。中止しました');
}

$files = glob(__DIR__ . '/../sql/*.sql');
// 対象が 0 件なのに終了コード 0 だと、--yes の自動実行で「適用できた」と誤解するので失敗にする
if ($files === false || $files === []) {
    stop('sql/ に実行する SQL ファイルがありません。フォルダとコミットを確かめてください。中止しました');
}

// sql/*.sql はスキーマ名を書かずにテーブルを作るので、作られる先は search_path の先頭（current_schema()）で決まる。
// 接続ロールに別の search_path が設定されていると、アプリから見えないスキーマに作られても成功扱いになるので、
// 実行前に接続して public であることを確かめる（この問い合わせは DB を変更しない）
try {
    $schema = db()->query('SELECT current_schema()')->fetchColumn();
} catch (PDOException $e) {
    stop('接続できませんでした（' . $e->getMessage() . '）。中止しました');
}
if ($schema !== 'public') {
    stop('SQL の作成先スキーマが public ではありません（' . var_export($schema, true) . '）。接続ロールの search_path を確かめてください。中止しました');
}

// 実際に接続するポートも表示する（ホストと DB 名が同じでポートだけ違う接続先を見分けるため）
echo '接続先: ' . $target['host'] . ':' . $target['port'] . '/' . $target['dbname'] . '（スキーマ: public）' . PHP_EOL;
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

foreach ($files as $file) {
    db()->exec(file_get_contents($file));
    echo '実行しました: ' . basename($file) . PHP_EOL;
}
