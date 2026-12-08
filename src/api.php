<?php
declare(strict_types=1);

// JSON を返す API の共通部分。返し方を全 API でそろえる（2026-12-02 決定）
//   成功：{"ok": true, "data": …}
//   失敗：{"ok": false, "error": {"code": "…", "message": "…", "fields": {…}}}

/** API として動いていることを記録する。例外やCSRF失敗のときも JSON で返すため */
function api_begin(): void
{
    $GLOBALS['zemi_api_request'] = true;
}

function is_api_request(): bool
{
    return ($GLOBALS['zemi_api_request'] ?? false) === true;
}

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

/** @param array<string,string> $fields 入力欄ごとのエラー文 */
function api_error(int $status, string $code, string $message, array $fields = []): never
{
    // fields は入力欄ごとのエラー。ないときも {} を返して形をそろえる
    $error = ['code' => $code, 'message' => $message, 'fields' => (object) $fields];
    api_send($status, ['ok' => false, 'error' => $error]);
}

/** リクエスト本文の JSON を配列で受け取る。大きすぎ・形式違いはエラーで終了する */
function api_json_body(int $maxBytes = 65536): array
{
    $body = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($body === false || strlen($body) > $maxBytes) {
        api_error(413, 'PAYLOAD_TOO_LARGE', '送信された内容が大きすぎます。');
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
 * 認証と CSRF の確認が終わったら呼ぶ。セッションのロックを外し、同じ人の別の画面（iframe）の
 * リクエストを待たせない（M9。転送のように時間のかかる処理で効く）。これ以降 $_SESSION を変えても保存されない。
 */
function api_release_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
}

/** 許可したメソッド以外は 405 で終了する */
function api_allow_methods(string ...$methods): string
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, $methods, true)) {
        header('Allow: ' . implode(', ', $methods));
        api_error(405, 'METHOD_NOT_ALLOWED', '対応していない操作です。');
    }
    return $method;
}
