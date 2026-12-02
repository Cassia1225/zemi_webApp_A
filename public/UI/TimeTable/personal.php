<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/timetable.php';

function timetable_reply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}

$userId = (int) require_login_api()['id'];
$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method, ['GET', 'POST'], true)) {
    header('Allow: GET, POST');
    timetable_reply(405, ['message' => '対応していない操作です。']);
}

$token = csrf_token();
if ($method === 'POST' && !hash_equals($token, $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
    timetable_reply(403, ['message' => 'ページを再読み込みしてから操作してください。']);
}

$pdo = db();
try {
    if ($method === 'POST') {
        $body = file_get_contents('php://input', false, null, 0, 8388609);
        if ($body === false || strlen($body) > 8388608) {
            timetable_reply(413, ['message' => '送信された時間割が大きすぎます。']);
        }
        [$revision, $years, $slots] = timetable_validate(json_decode($body, true, 32, JSON_THROW_ON_ERROR));
    }

    $pdo->beginTransaction();
    if ($method === 'GET') {
        $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    } else {
        // 別端末からの同時保存を順番に処理してから、読み込んだ版と照合する。
        $lock = $pdo->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE');
        $lock->execute([$userId]);
        if ($lock->fetchColumn() === false) {
            $pdo->rollBack();
            timetable_reply(401, ['message' => 'ログインしてください。']);
        }
    }
    $state = timetable_state($pdo, $userId);
    if ($method === 'POST') {
        if (!hash_equals($state['revision'], $revision)) {
            $pdo->rollBack();
            timetable_reply(409, ['message' => '別の画面で時間割が更新されました。最新の内容を確認して操作し直してください。']);
        }
        timetable_write($pdo, $userId, $state, $years, $slots);
        $state = timetable_state($pdo, $userId);
    }
    $pdo->commit();
    timetable_reply(200, ['csrfToken' => $token] + $state);
} catch (InvalidArgumentException | JsonException $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    timetable_reply(422, ['message' => $error instanceof JsonException ? '時間割の形式を確認してください。' : $error->getMessage()]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $error;
}
