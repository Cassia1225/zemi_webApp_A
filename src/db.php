<?php
declare(strict_types=1);

// DB接続はここだけで行う。各機能は db() で接続を受け取り、SQLを実行する

/**
 * DATABASE_URL（postgresql://ユーザー:パスワード@ホスト:ポート/DB名?sslmode=...）を分解して確かめる。
 * 接続にも bin/migrate.php の接続先の表示にも、この結果だけを使う（表示と実際の接続先をずらさないため）。
 * @return array{host: string, port: int, dbname: string, sslmode: string, channel_binding: ?string, user: string, pass: string}
 */
function db_config(): array
{
    $url = env('DATABASE_URL');
    $parts = parse_url($url);
    if (!preg_match('#^postgres(?:ql)?://#i', $url) || !is_array($parts) || !isset($parts['host'], $parts['path'])) {
        throw new RuntimeException('DATABASE_URL は postgresql://ユーザー:パスワード@ホスト/DB名 の形にしてください');
    }
    // parse_url() はタブなどの制御文字を _ に置き換えて通してしまうので、空白・制御文字を含む URL は先に止める
    if (preg_match('/[\x00-\x20\x7f]/', $url)) {
        throw new RuntimeException('DATABASE_URL に空白や改行などが入っています');
    }
    // # 以降は parse_url() が fragment として分け、ここでは検証も使用もしない。そこに書いた sslmode などが
    // 黙って無視されないよう、# を含む URL は止める（パスワードの # は %23 と書く）
    if (str_contains($url, '#')) {
        throw new RuntimeException('DATABASE_URL に # が入っています。パスワードなどの # は %23 と書いてください');
    }
    // %ZZ のような崩れたパーセント表記は libpq なら拒否する。こちらでもそのまま値にせず止める
    if (preg_match('/%(?![0-9A-Fa-f]{2})/', $url)) {
        throw new RuntimeException('DATABASE_URL のパーセント表記（%xx）を確認してください');
    }
    // parse_str() は max_input_vars を超えた引数を黙って捨てる（後ろの sslmode が消え得る）ので、自分で分ける
    $query = [];
    foreach (explode('&', $parts['query'] ?? '') as $pair) {
        if ($pair === '') {
            continue;
        }
        [$key, $value] = array_pad(explode('=', $pair, 2), 2, '');
        $key = rawurldecode($key);
        // sslmode[]=... のような形を「sslmode なし」と読んで require に落とさないよう、引数名は英字と _ だけ許す
        if (!preg_match('/^[A-Za-z_]+$/D', $key)) {
            throw new RuntimeException('DATABASE_URL の引数名 ' . $key . ' を確認してください');
        }
        if (array_key_exists($key, $query)) {
            throw new RuntimeException('DATABASE_URL の引数 ' . $key . ' が重複しています');
        }
        $query[$key] = rawurldecode($value);
    }
    // sslrootcert などは libpq では TLS の検証方法を変えるが、ここでは PDO に渡さない。
    // 黙って捨てると検証が弱まり得るので、扱える引数（sslmode・channel_binding）以外は止める
    foreach (array_keys($query) as $key) {
        if (!in_array($key, ['sslmode', 'channel_binding'], true)) {
            throw new RuntimeException('DATABASE_URL の引数 ' . $key . ' には対応していません。sslmode と channel_binding だけにしてください');
        }
    }

    // parse_url() は「:543x」を 543 と読むので、ポートは元の文字列で数字だけかを確かめる
    $authority = substr($url, strpos($url, '://') + 3);
    $authority = substr($authority, 0, strcspn($authority, '/?#'));
    $hostPort = substr($authority, (int) strrpos('@' . $authority, '@'));
    // IPv6 は [::1]:5432 のように角かっこで囲むので、] より後の : だけをポートの区切りとみなす
    $afterHost = str_starts_with($hostPort, '[') ? (string) substr($hostPort, (int) strpos($hostPort, ']') + 1) : $hostPort;
    $rawPort = str_contains($afterHost, ':') ? substr($afterHost, strrpos($afterHost, ':') + 1) : null;
    if ($rawPort !== null && (!preg_match('/^[0-9]+$/D', $rawPort) || (int) $rawPort < 1 || (int) $rawPort > 65535)) {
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
    // 角かっこは IPv6 アドレスのときだけ使える。[localhost] や [dead] のような形は崩れた URL として止める
    $isIpv6 = str_starts_with($host, '[');
    if ($isIpv6) {
        $host = substr($host, 1, -1);
        if (!str_ends_with($parts['host'], ']') || filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) === false) {
            throw new RuntimeException('DATABASE_URL のホスト名を確認してください');
        }
    }

    // channel_binding は Neon の接続文字列に入っている（require）。書いてあれば決まった値だけ通して PDO に渡す
    $channelBinding = $query['channel_binding'] ?? null;
    if ($channelBinding !== null && !in_array($channelBinding, ['disable', 'prefer', 'require'], true)) {
        throw new RuntimeException('DATABASE_URL の channel_binding を確認してください');
    }

    $config = [
        // PDO には IPv6 を角かっこなしで渡す
        'host' => $host,
        'port' => $rawPort === null ? 5432 : (int) $rawPort,
        // 先頭の区切りの / を 1 文字だけ外す。//app を ltrim で app にすると、/app と読む libpq と食い違う
        'dbname' => rawurldecode(substr($parts['path'], 1)),
        'sslmode' => $sslmode,
        'channel_binding' => $channelBinding,
        'user' => rawurldecode($parts['user'] ?? ''),
        'pass' => rawurldecode($parts['pass'] ?? ''),
    ];
    // PDO は接続文字列の ; を空白に置き換えて libpq に渡し、libpq は空白で設定を区切る。
    // 値に ; や空白、引用符が入ると別の設定として読まれ、表示とは違う DB につながり得るので、それらを含む値は止める。
    // = と / も止める（/ は //app のような崩れたパスを防ぐため。PDO は接続文字列に user= や password= があると、別に渡したユーザー名・パスワードを使わない）。
    // DB 名はそれ以外の見える ASCII 文字（app.dev・team$demo・app+test など）を許し、接続文字列では '...' で囲む。
    // PostgreSQL は 64 バイト以上の DB 名を 63 バイトに切り詰めてつなぐので、表示とずれないよう長い名前も止める
    if ((!$isIpv6 && !preg_match('/^[a-z0-9.-]+$/D', $config['host']))
        || !preg_match('/^[\x21-\x7e]+$/D', $config['dbname'])
        || strpbrk($config['dbname'], ";'\\=/") !== false
        || strlen($config['dbname']) > 63) {
        throw new RuntimeException('DATABASE_URL のホスト名・DB名を確認してください');
    }
    // %00 を戻すと NUL 文字になり、PDO は NUL より前だけを使うので、入力と実際の値がずれる。復号後の NUL は止める
    foreach ([$config['user'], $config['pass'], $config['dbname'], ...array_values($query)] as $value) {
        if (str_contains((string) $value, "\0")) {
            throw new RuntimeException('DATABASE_URL に %00 が入っています');
        }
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
        "pgsql:host=%s;port=%d;dbname='%s';sslmode=%s",
        $config['host'],
        $config['port'],
        $config['dbname'],
        $config['sslmode']
    );
    if ($config['channel_binding'] !== null) {
        $dsn .= ';channel_binding=' . $config['channel_binding'];
    }

    // 文の準備（prepare）と実行（execute）を別々に送らず、1回の通信でまとめて送る。
    // DB が遠い（Neon は米国）と1文ごとの往復が体感の遅さになり、プール接続（-pooler）でも
    // 準備した文の名前がぶつかる問題（25P02）を避けられる。PHP 8.4 以降は定数の置き場所が変わった。
    $disablePrepares = class_exists(\Pdo\Pgsql::class)
        ? \Pdo\Pgsql::ATTR_DISABLE_PREPARES
        : PDO::PGSQL_ATTR_DISABLE_PREPARES;

    $pdo = new PDO($dsn, $config['user'], $config['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        $disablePrepares => true,
    ]);
    return $pdo;
}

/** $work の中の SQL を、全部成功か全部取り消しにする。戻り値は $work の戻り値 */
function db_transaction(callable $work): mixed
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $result = $work($pdo);
        $pdo->commit();
        return $result;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}
