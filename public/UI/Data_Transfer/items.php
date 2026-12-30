<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/transfer.php';

$userId = (int) require_login_api()['id'];
$method = api_allow_methods('GET', 'POST');
$action = $_GET['action'] ?? ($method === 'GET' ? 'list' : 'save');
if ($method === 'POST') {
    require_csrf();
}
api_release_session();

try {
    $pdo = db();
    transfer_cleanup($pdo);

    if ($method === 'GET') {
        if ($action === 'list') {
            api_ok(transfer_list($pdo, $userId));
        }
        if ($action === 'download') {
            transfer_send_file(transfer_owner_item($pdo, $userId, transfer_id($_GET['id'] ?? null)));
        }
    } elseif ($action === 'save') {
        // PHP が送信全体を受け取れなかったときは、フォームもファイルも空になる。
        $postLimit = ini_get('post_max_size') ?: '0';
        $postLimitBytes = ini_parse_quantity($postLimit);
        if ($postLimitBytes > 0 && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $postLimitBytes
            && $_POST === [] && $_FILES === []) {
            throw new TransferProblem(413, 'FILE_TOO_LARGE', "サーバーが1回の送信で受け取れる上限（{$postLimit}）を超えています。");
        }
        api_ok(transfer_save($pdo, $userId, $_POST, $_FILES), 201);
    } elseif (in_array($action, ['share', 'stop', 'delete'], true)) {
        $input = api_json_body();
        if ($action === 'share') {
            api_ok(transfer_issue_share($pdo, $userId, transfer_share_ids($input['ids'] ?? null)));
        }
        $id = transfer_id($input['id'] ?? null);
        if ($action === 'stop') {
            transfer_stop_share($pdo, $userId, $id);
        } else {
            transfer_delete($pdo, $userId, $id);
        }
        api_ok();
    }

    api_error(404, 'UNKNOWN_ACTION', '操作を確認してください。');
} catch (TransferProblem $error) {
    api_error($error->status, $error->errorCode, $error->getMessage());
}
