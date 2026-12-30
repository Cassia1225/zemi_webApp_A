<?php

declare(strict_types=1);

// 画面表示の共通部分

/** HTMLに出す値は必ずこれを通してインジェクション対策 */
function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}

function redirect(string $path): never
{
    header('Location: ' . $path, true, 303);
    exit;
}

/** iframe の中から、画面全体を移す。Location で移すと iframe の中だけが変わり、Home が二重に出ることがあるため */
function redirect_top(string $path): never
{
?>
    <!DOCTYPE html>
    <html lang="ja">

    <head>
        <meta charset="UTF-8">
        <title>学生サポートアプリ</title>
        <script>
            window.top.location.replace(<?= json_encode($path, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>);
        </script>
    </head>

    <body>
        <a href="<?= h($path) ?>" target="_top">ログイン画面へ進む</a>
    </body>

    </html>
<?php
    exit;
}

/** POSTの文字列を受け取る（配列などが送られても壊れないように） */
function post_string(string $key): string
{
    $value = $_POST[$key] ?? '';
    return is_string($value) ? $value : '';
}

function flash(string $message): void
{
    $_SESSION['flash'] = $message;
}

/** $css は、その画面の CSS の URL。指定しなければログイン画面の形になる */
function page_header(string $title, string $css = '/css/Login.css?v=4'): void
{
    $flash = $_SESSION['flash'] ?? null;
    unset($_SESSION['flash']);
?>
    <!DOCTYPE html>
    <html lang="ja">

    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title><?= h($title) ?> | 学生サポートアプリ</title>
        <link rel="stylesheet" href="<?= h($css) ?>">
        <script src="/js/glass.js?v=1"></script>
    </head>

    <body>
        <main>
            <p class="app-name"></p>
            <h1><?= h($title) ?></h1><?php // ログイン画面なら、ここにログインが入る。 ?>
            <?php if ($flash !== null): ?>
                <p class="notice"><?= h($flash) ?></p>
            <?php endif; ?>
        <?php
    }

    function page_footer(): void
    {
        echo "</main>\n</body>\n</html>\n";
    }

    /** 入力エラーを一覧で表示する */
    function show_errors(array $errors): void
    {
        if ($errors === []) {
            return;
        }
        echo '<ul class="errors" role="alert">';
        foreach ($errors as $error) {
            echo '<li>' . h($error) . '</li>';
        }
        echo '</ul>';
    }
