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

    // parse_url() は「:543x」を 543 と読むので、ポートは元の文字列で数字だけかを確かめる
    $authority = substr($url, strpos($url, '://') + 3);
    $authority = substr($authority, 0, strcspn($authority, '/?#'));
    $hostPort = substr($authority, (int) strrpos('@' . $authority, '@'));
    // IPv6 は [::1]:5432 のように角かっこで囲むので、] より後の : だけをポートの区切りとみなす
    $afterHost = str_starts_with($hostPort, '[') ? (string) substr($hostPort, (int) strpos($hostPort, ']') + 1) : $hostPort;
    $rawPort = str_contains($afterHost, ':') ? substr($afterHost, strrpos($afterHost, ':') + 1) : null;
    if ($rawPort !== null && (!ctype_digit($rawPort) || (int) $rawPort < 1 || (int) $rawPort > 65535)) {
        throw new RuntimeException('DATABASE_URL のポートを確認してください');
    }

    // sslmode は書いていなければ require。書いてあるのに形が違うときは、黙って require にせず止める
    // （verify-full のつもりが証明書の確認なしになるのを防ぐ）
    $sslmode = array_key_exists('sslmode', $query) ? $query['sslmode'] : 'require';
    $allowedModes = ['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'];
    if (!is_string($sslmode) || !in_array($sslmode, $allowedModes, true)) {
        throw new RuntimeException('DATABASE_URL の sslmode を確認してください');
    }

    $host = strtolower($parts['host']);
    $config = [
        // PDO には IPv6 を角かっこなしで渡す
        'host' => str_starts_with($host, '[') ? trim($host, '[]') : $host,
        'port' => $rawPort === null ? 5432 : (int) $rawPort,
        'dbname' => urldecode(ltrim($parts['path'], '/')),
        'sslmode' => $sslmode,
        'user' => urldecode($parts['user'] ?? ''),
        'pass' => urldecode($parts['pass'] ?? ''),
    ];
    // PDO の接続文字列は ; と = で区切る。値にこれらや空白が入ると、別の設定として読まれ、
    // 表示とは違う DB につながり得るので、使える文字だけを許す（DB 名は app.dev のような . も可）
    if (!preg_match('/^(?:[a-z0-9.-]+|[0-9a-f:]+)$/D', $config['host'])
        || !preg_match('/^[A-Za-z0-9_.-]+$/D', $config['dbname'])) {
        throw new RuntimeException('DATABASE_URL のホスト名・DB名を確認してください');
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
