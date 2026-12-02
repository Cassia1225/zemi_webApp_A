<?php
declare(strict_types=1);

// CSRF対策：別サイトから勝手にフォーム送信されるのを防ぐ

function csrf_token(): string
{
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf_token" value="' . h(csrf_token()) . '">';
}

function require_csrf(): void
{
    $sent = $_POST['csrf_token'] ?? $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals(csrf_token(), $sent)) {
        if (is_api_request()) {
            api_error(403, 'CSRF_FAILED', 'ページを再読み込みしてから操作してください。');
        }
        http_response_code(403);
        exit('ページの有効期限が切れました。前の画面に戻って再読み込みしてください。');
    }
}
