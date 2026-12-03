<?php
declare(strict_types=1);

// 時間割の共有 API（?action= で操作を選ぶ）
//   GET  list            自分の共有用IDと、見せている相手・見せてくれている人の一覧
//   GET  lookup&id=…     共有用IDの相手の表示名を確かめる（回数制限あり）
//   GET  view&id=…       見せてくれている人の時間割（共有の行があるときだけ。メモは含まない）
//   POST add    {shareId}         相手に自分の時間割を見せる
//   POST remove {shareId, role}   共有をやめる（role=viewer：見せている相手を外す / owner：見せてくれている人を外す）

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/timetable_share.php';

$user = require_login_api();
$userId = (int) $user['id'];
$method = api_allow_methods('GET', 'POST');
$action = $_GET['action'] ?? '';
if ($method === 'POST') {
    require_csrf();
}
$csrfToken = csrf_token();
api_release_session();
$pdo = db();

/** 相手探しの回数制限（共有用IDの総当たり対策）。1人15分に20回まで */
function share_limit(int $userId): void
{
    if (!rate_limit_allow('share-lookup:' . $userId, 20)) {
        api_error(429, 'TOO_MANY_REQUESTS', '相手の確認が多すぎます。しばらくしてからお試しください。');
    }
}

function share_target(PDO $pdo, mixed $value, bool $limited, int $userId): array
{
    $shareId = share_id_normalize($value);
    if ($shareId === null) {
        api_error(422, 'VALIDATION_FAILED', '共有用IDは12文字の英数字です。', ['shareId' => '12文字の英数字で入力してください']);
    }
    if ($limited) {
        share_limit($userId);
    }
    $target = share_find_user($pdo, $shareId);
    if ($target === null) {
        api_error(404, 'NOT_FOUND', 'この共有用IDのアカウントは見つかりません。');
    }
    return $target;
}

if ($method === 'GET') {
    switch ($action) {
        case 'list':
            api_ok(['myShareId' => $user['public_share_id'], 'csrfToken' => $csrfToken] + share_lists($pdo, $userId));
        case 'lookup':
            $target = share_target($pdo, $_GET['id'] ?? null, true, $userId);
            if ((int) $target['id'] === $userId) {
                api_error(422, 'SELF_SHARE', '自分の共有用IDです。相手の共有用IDを入力してください。');
            }
            api_ok(['shareId' => $target['public_share_id'], 'name' => $target['display_name']]);
        case 'view':
            $owner = share_target($pdo, $_GET['id'] ?? null, false, $userId);
            $allowed = $pdo->prepare('SELECT 1 FROM timetable_shares WHERE owner_user_id = ? AND viewer_user_id = ?');
            $allowed->execute([(int) $owner['id'], $userId]);
            if ($allowed->fetchColumn() === false) {
                // 共有されていないときも「見つからない」と同じ応答にする
                api_error(404, 'NOT_FOUND', 'この共有用IDのアカウントは見つかりません。');
            }
            api_ok(['name' => $owner['display_name']] + share_timetable($pdo, (int) $owner['id']));
    }
    api_error(404, 'NOT_FOUND', '対応していない操作です。');
}

$body = api_json_body();
switch ($action) {
    case 'add':
        $target = share_target($pdo, $body['shareId'] ?? null, true, $userId);
        if ((int) $target['id'] === $userId) {
            api_error(422, 'SELF_SHARE', '自分の共有用IDです。相手の共有用IDを入力してください。');
        }
        $pdo->prepare(
            'INSERT INTO timetable_shares (owner_user_id, viewer_user_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
        )->execute([$userId, (int) $target['id']]);
        api_ok(share_lists($pdo, $userId));
    case 'remove':
        $target = share_target($pdo, $body['shareId'] ?? null, false, $userId);
        $role = $body['role'] ?? '';
        if ($role === 'viewer') {
            $pdo->prepare('DELETE FROM timetable_shares WHERE owner_user_id = ? AND viewer_user_id = ?')
                ->execute([$userId, (int) $target['id']]);
        } elseif ($role === 'owner') {
            $pdo->prepare('DELETE FROM timetable_shares WHERE owner_user_id = ? AND viewer_user_id = ?')
                ->execute([(int) $target['id'], $userId]);
        } else {
            api_error(422, 'VALIDATION_FAILED', '解除する相手の種類を確認してください。');
        }
        api_ok(share_lists($pdo, $userId));
}
api_error(404, 'NOT_FOUND', '対応していない操作です。');
