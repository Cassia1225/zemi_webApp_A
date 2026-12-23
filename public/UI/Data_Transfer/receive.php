<?php
declare(strict_types=1);

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/transfer.php';

$userId = (int) require_login_api()['id'];
api_allow_methods('POST');
require_csrf();
api_release_session();

try {
    $input = api_json_body();
    $pdo = db();
    transfer_cleanup($pdo);
    if (array_key_exists('ticket', $input)) {
        transfer_download_shared($pdo, $userId, $input['ticket']);
    }
    api_ok(transfer_receive($pdo, $userId, $input['code'] ?? null));
} catch (TransferProblem $error) {
    api_error($error->status, $error->errorCode, $error->getMessage());
}
