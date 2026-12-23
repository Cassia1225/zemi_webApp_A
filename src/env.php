<?php

declare(strict_types=1);

// .env の読み込み

function load_env(string $path): void
{
    if (!is_file($path)) {
        return;
    }
    foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
            continue;
        }
        [$key, $value] = explode('=', $line, 2);
        $_ENV[trim($key)] = trim(trim($value), "\"'");
    }
}

// .env の値を先に見て、なければサーバーの環境変数（Render の Environment など）を見る。
// PHP の設定（variables_order に E がない）によっては、環境変数が $_ENV に入らないため。
function env(string $key, string $default = ''): string
{
    $value = $_ENV[$key] ?? '';
    if ($value === '') {
        $fromServer = getenv($key);
        $value = $fromServer === false ? '' : $fromServer;
    }
    return $value === '' ? $default : $value;
}

load_env(__DIR__ . '/../.env');
#つまるところ、ここのfileを変更すれば読み込みを変えられるので、開発用やneon用、大学サーバー用で変えられる。
