<?php
declare(strict_types=1);

// API の返し方をそろえる（2026-12-02 決定）。
// 成功は {"ok": true, "data": ...}、失敗は {"ok": false, "error": {"code", "message", "fields"}}。
// 画面側の public/js/api.js が ok と HTTP ステータスで分岐するので、各 API はこの 2 つだけで返す。

function api_send(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}

function api_ok(mixed $data = null, int $status = 200): never
{
    api_send($status, ['ok' => true, 'data' => $data]);
}

/**
 * @param array<string, string> $fields 入力欄ごとの理由（422 のときに使う）
 */
function api_error(int $status, string $code, string $message, array $fields = []): never
{
    $error = ['code' => $code, 'message' => $message];
    if ($fields !== []) {
        $error['fields'] = $fields;
    }
    api_send($status, ['ok' => false, 'error' => $error]);
}

/** 許可したメソッド以外は 405 で断る */
function api_require_method(string ...$methods): string
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, $methods, true)) {
        header('Allow: ' . implode(', ', $methods));
        api_error(405, 'METHOD_NOT_ALLOWED', '対応していない操作です。');
    }
    return $method;
}

/** fetch から送られた CSRF トークン（X-CSRF-Token ヘッダー）を確かめる */
function api_require_csrf(): void
{
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals(csrf_token(), $sent)) {
        api_error(403, 'CSRF', 'ページを再読み込みしてから操作してください。');
    }
}

/**
 * JSON の本文を読む。大きすぎる本文は 413、形が壊れていれば 422 を返す。
 * @return array<mixed>
 */
function api_json_body(int $maxBytes = 65536): array
{
    $body = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($body === false || strlen($body) > $maxBytes) {
        api_error(413, 'TOO_LARGE', '送信された内容が大きすぎます。');
    }
    try {
        $data = json_decode($body, true, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        api_error(422, 'INVALID_JSON', '送信された内容の形式を確認してください。');
    }
    if (!is_array($data)) {
        api_error(422, 'INVALID_JSON', '送信された内容の形式を確認してください。');
    }
    return $data;
}

/**
 * 認証と CSRF の確認が済んだ API で呼ぶ。
 * セッションを書き込み終えて閉じ、同じ人の別の iframe からの要求を待たせないようにする（M9）。
 * これ以降 $_SESSION を変えても保存されない。
 */
function api_release_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
}
