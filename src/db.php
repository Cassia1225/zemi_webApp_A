<?php
declare(strict_types=1);

// DB接続はここだけで行う。各機能は db() で接続を受け取り、SQLを実行する

/**
 * DATABASE_URL（postgresql://ユーザー:パスワード@ホスト:ポート/DB名?sslmode=...）を分解して確かめる。
 * 接続にも bin/migrate.php の接続先の表示にも、この結果だけを使う（表示と実際の接続先をずらさないため）。
 * @return array{host: string, port: int, dbname: string, sslmode: string, user: string, pass: string}
 */
function db_config(): array
{
    $url = env('DATABASE_URL');
    $parts = parse_url($url);
    if (!preg_match('#^postgres(?:ql)?://#i', $url) || !is_array($parts) || !isset($parts['host'], $parts['path'])) {
        throw new RuntimeException('DATABASE_URL は postgresql://ユーザー:パスワード@ホスト/DB名 の形にしてください');
    }
    parse_str($parts['query'] ?? '', $query);

    $config = [
        'host' => strtolower($parts['host']),
        'port' => $parts['port'] ?? 5432,
        'dbname' => urldecode(ltrim($parts['path'], '/')),
        'sslmode' => is_string($query['sslmode'] ?? null) ? $query['sslmode'] : 'require',
        'user' => urldecode($parts['user'] ?? ''),
        'pass' => urldecode($parts['pass'] ?? ''),
    ];
    // PDO の接続文字列は ; と = で区切る。値にこれらや空白が入ると、別の設定として読まれ、
    // 表示とは違う DB につながり得るので、使える文字だけを許す
    $allowedModes = ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'];
    if (!preg_match('/^[a-z0-9.-]+$/D', $config['host'])
        || !preg_match('/^[A-Za-z0-9_-]+$/D', $config['dbname'])
        || !in_array($config['sslmode'], $allowedModes, true)) {
        throw new RuntimeException('DATABASE_URL のホスト名・DB名・sslmode を確認してください');
    }
    return $config;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = db_config();
    // PDOは postgresql://... の形式を受け取れないので組み立て直す
    $dsn = sprintf(
        'pgsql:host=%s;port=%d;dbname=%s;sslmode=%s',
        $config['host'],
        $config['port'],
        $config['dbname'],
        $config['sslmode']
    );

    $pdo = new PDO($dsn, $config['user'], $config['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}
