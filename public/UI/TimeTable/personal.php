<?php
declare(strict_types=1);

// 本人の時間割の読み込み（GET）と保存（POST）。返し方は src/api.php の形にそろえる

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/timetable.php';

$userId = (int) require_login_api()['id'];
$method = api_allow_methods('GET', 'POST');
if ($method === 'POST') {
    require_csrf();
}
$csrfToken = csrf_token();
api_release_session();

$pdo = db();
try {
    if ($method === 'POST') {
        [$revision, $years, $slots] = timetable_validate(api_json_body(8388608));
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
            api_error(401, 'UNAUTHENTICATED', 'ログインしてください。');
        }
    }
    $state = timetable_state($pdo, $userId);
    if ($method === 'POST') {
        if (!hash_equals($state['revision'], $revision)) {
            $pdo->rollBack();
            api_error(409, 'CONFLICT', '別の画面で時間割が更新されました。最新の内容を確認して操作し直してください。');
        }
        timetable_write($pdo, $userId, $state, $years, $slots);
        $state = timetable_state($pdo, $userId);
    }
    $pdo->commit();
    api_ok(['csrfToken' => $csrfToken] + $state);
} catch (InvalidArgumentException $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    api_error(422, 'VALIDATION_FAILED', $error->getMessage());
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $error;
}
