<?php

declare(strict_types=1);

require_once __DIR__ . '/transfer_file.php';

const TRANSFER_MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MiB
const TRANSFER_MAX_TEXT_LENGTH = 20000;
const TRANSFER_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

final class TransferProblem extends RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message
    ) {
        parent::__construct($message);
    }
}

function transfer_id(mixed $value): int
{
    if ((!is_int($value) && !is_string($value)) || !ctype_digit((string) $value)) {
        throw new TransferProblem(422, 'INVALID_ITEM', '対象を確認してください。');
    }
    $id = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($id === false) {
        throw new TransferProblem(422, 'INVALID_ITEM', '対象を確認してください。');
    }
    return $id;
}

function transfer_quota(string $name, int $default): int
{
    $value = filter_var(env($name, (string) $default), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($value === false) {
        throw new RuntimeException('Invalid transfer quota: ' . $name);
    }
    return $value;
}

function transfer_cleanup(PDO $pdo): void
{
    transfer_cleanup_local_files();
    foreach (['transfer_shares', 'transfer_items'] as $table) {
        // 上限と SKIP LOCKED で、別リクエストが使っている行を掃除のために待たない。
        $pdo->exec(
            "DELETE FROM {$table} WHERE id IN (
                SELECT id FROM {$table}
                WHERE expires_at < now() - interval '1 day'
                ORDER BY expires_at LIMIT 50 FOR UPDATE SKIP LOCKED
            )"
        );
    }
}

function transfer_public_item(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'kind' => $row['kind'],
        'text' => $row['text_body'],
        'name' => $row['file_name'],
        'size' => (int) $row['size_bytes'],
        'expiresAt' => $row['expires_at'],
    ];
}

function transfer_list(PDO $pdo, int $ownerId): array
{
    // share_count は、この項目と同じ有効なコードで渡している件数（共有していなければ 0）。
    $stmt = $pdo->prepare(
        'SELECT i.*, (
            SELECT count(*) FROM transfer_share_items mine
            JOIN transfer_shares s ON s.id = mine.share_id AND s.revoked_at IS NULL AND s.expires_at > now()
            JOIN transfer_share_items other ON other.share_id = s.id
            JOIN transfer_items o ON o.id = other.item_id AND o.deleted_at IS NULL AND o.expires_at > now()
            WHERE mine.item_id = i.id
         ) AS share_count
         FROM transfer_items i
         WHERE i.owner_id = ? AND i.deleted_at IS NULL AND i.expires_at > now()
         ORDER BY i.created_at DESC, i.id DESC'
    );
    $stmt->execute([$ownerId]);
    return array_map(
        static fn(array $row): array => transfer_public_item($row) + [
            'sharing' => (int) $row['share_count'] > 0,
            'shareCount' => (int) $row['share_count'],
        ],
        $stmt->fetchAll()
    );
}

function transfer_owner_item(PDO $pdo, int $ownerId, int $id, bool $lock = false): array
{
    $stmt = $pdo->prepare(
        'SELECT * FROM transfer_items WHERE id = ? AND owner_id = ?
         AND deleted_at IS NULL AND expires_at > clock_timestamp()' . ($lock ? ' FOR UPDATE' : '')
    );
    $stmt->execute([$id, $ownerId]);
    $item = $stmt->fetch();
    if (!$item) {
        throw new TransferProblem(404, 'ITEM_NOT_FOUND', '保存した内容が見つかりません。');
    }
    return $item;
}

function transfer_save(PDO $pdo, int $ownerId, array $post, array $files): array
{
    $kind = $post['kind'] ?? null;
    $body = $post['text'] ?? null;
    $upload = $files['file'] ?? null;
    $hasFile = $upload !== null && ($upload['error'] ?? null) !== UPLOAD_ERR_NO_FILE;

    if (count($files) > ($upload === null ? 0 : 1) || ($body !== null && !is_string($body))) {
        throw new TransferProblem(422, 'INVALID_ITEM', '文章かファイルを1つ選んでください。');
    }
    if ($kind === 'file' && $hasFile && ($body === null || $body === '')) {
        [$path, $name, $mime, $bytes] = transfer_validate_upload($upload);
        $r2Key = transfer_new_key();
        $body = null;
    } elseif ($kind === 'text' && !$hasFile && is_string($body)) {
        if (
            !mb_check_encoding($body, 'UTF-8') || str_contains($body, "\0") ||
            trim($body) === '' || mb_strlen($body, 'UTF-8') > TRANSFER_MAX_TEXT_LENGTH
        ) {
            throw new TransferProblem(422, 'INVALID_TEXT', '文章を1〜20,000文字で入力してください。');
        }
        $path = $name = $mime = $r2Key = null;
        $bytes = strlen($body);
    } else {
        throw new TransferProblem(422, 'INVALID_ITEM', '文章かファイルを1つ選んでください。');
    }

    // 明らかに上限を超えるものは、ファイルを送る前に断る。
    transfer_check_quota($pdo, $ownerId, $bytes);
    // ファイルの送信は時間がかかるので、ロックを取る前に済ませる（ほかの人の保存を待たせない）。
    if ($r2Key !== null) {
        transfer_store_file($r2Key, $path, $mime);
    }

    $committing = false;
    try {
        $pdo->beginTransaction();
        // 全体の容量も見るため、全利用者の保存を同じロックにそろえる。
        $pdo->query('SELECT pg_advisory_xact_lock(749218, 1)')->closeCursor();
        // 送っている間に別の保存が終わっていることがあるので、ロックの中でもう一度確かめる。
        transfer_check_quota($pdo, $ownerId, $bytes);

        // ファイルがまだ存在しない状態を利用者から見えないよう、保存の成功後に登録する。
        $stmt = $pdo->prepare(
            "INSERT INTO transfer_items
             (owner_id, kind, text_body, file_name, mime_type, size_bytes, r2_key, created_at, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp() + interval '7 days')
             RETURNING *"
        );
        $stmt->execute([$ownerId, $kind, $body, $name, $mime, $bytes, $r2Key]);
        $item = $stmt->fetch();
        $committing = true;
        $pdo->commit();
        return transfer_public_item($item) + ['sharing' => false, 'shareCount' => 0];
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        // 登録しなかったファイルは消す。COMMIT の結果が不明な場合は消さない（孤立物は8日で消える）。
        if ($r2Key !== null && !$committing) {
            try {
                transfer_remove_file($r2Key);
            } catch (TransferProblem) {
                error_log('Transfer: file cleanup deferred after failed save');
            }
        }
        throw $error;
    }
}

// この項目を足しても上限内かを確かめる。超えるなら TransferProblem を投げる。
function transfer_check_quota(PDO $pdo, int $ownerId, int $bytes): void
{
    $ownerBytes = transfer_quota('TRANSFER_OWNER_MAX_BYTES', 100 * 1024 * 1024);
    $ownerItems = transfer_quota('TRANSFER_OWNER_MAX_ITEMS', 20);
    $totalBytes = transfer_quota('TRANSFER_TOTAL_MAX_BYTES', 2 * 1024 * 1024 * 1024);
    $stmt = $pdo->prepare(
        'SELECT count(*) FILTER (WHERE owner_id = ?) AS owner_items,
                coalesce(sum(size_bytes) FILTER (WHERE owner_id = ?), 0) AS owner_bytes,
                coalesce(sum(size_bytes), 0) AS total_bytes
         FROM transfer_items WHERE deleted_at IS NULL AND expires_at > statement_timestamp()'
    );
    $stmt->execute([$ownerId, $ownerId]);
    $usage = $stmt->fetch();
    if ((int) $usage['owner_items'] >= $ownerItems || (int) $usage['owner_bytes'] + $bytes > $ownerBytes) {
        throw new TransferProblem(413, 'QUOTA_EXCEEDED', '共有ボックスの上限に達しました。不要な項目を削除してください。');
    }
    if ((int) $usage['total_bytes'] + $bytes > $totalBytes) {
        throw new TransferProblem(503, 'STORAGE_FULL', '共有ボックス全体の空きがありません。');
    }
}

function transfer_delete(PDO $pdo, int $ownerId, int $id): void
{
    $stmt = $pdo->prepare(
        'UPDATE transfer_items SET deleted_at = now()
         WHERE id = ? AND owner_id = ? AND deleted_at IS NULL AND expires_at > now()
         RETURNING r2_key'
    );
    $stmt->execute([$id, $ownerId]);
    $item = $stmt->fetch();
    $stmt->closeCursor();
    if (!$item) {
        throw new TransferProblem(404, 'ITEM_NOT_FOUND', '保存した内容が見つかりません。');
    }
    if ($item['r2_key'] !== null) {
        try {
            transfer_remove_file($item['r2_key']);
        } catch (TransferProblem) {
            // DB はすでに削除済み。再公開せず、実物はライフサイクルで削除する。
            error_log('Transfer: file cleanup deferred after deleting item ' . $id);
        }
    }
}

function transfer_key(): string
{
    $hex = env('TRANSFER_CODE_KEY');
    if (strlen($hex) !== 64 || !ctype_xdigit($hex)) {
        throw new TransferProblem(503, 'TRANSFER_NOT_CONFIGURED', '共有コードの設定が完了していません。');
    }
    return hex2bin($hex);
}

function transfer_share_invalid(): never
{
    throw new TransferProblem(404, 'SHARE_INVALID', '共有コードが無効です。コードを確認するか、送った人に確認してください。');
}

// 指定した項目を含むコードを止める。まとめて渡しているコードは、全部の項目で使えなくなる。
function transfer_revoke(PDO $pdo, int $itemId): void
{
    $stmt = $pdo->prepare(
        'UPDATE transfer_shares SET revoked_at = now()
         WHERE revoked_at IS NULL AND id IN (SELECT share_id FROM transfer_share_items WHERE item_id = ?)'
    );
    $stmt->execute([$itemId]);
}

function transfer_share_ids(mixed $value): array
{
    if (!is_array($value) || $value === [] || count($value) > 100) {
        throw new TransferProblem(422, 'INVALID_ITEM', '対象を確認してください。');
    }
    $ids = array_values(array_unique(array_map(transfer_id(...), $value)));
    sort($ids); // いつも同じ順に行をロックする
    return $ids;
}

function transfer_issue_share(PDO $pdo, int $ownerId, array $ids): array
{
    $code = (new Random\Randomizer())->getBytesFromString(TRANSFER_CODE_ALPHABET, 10);
    $hash = hash_hmac('sha256', $code, transfer_key());
    $display = substr($code, 0, 5) . '-' . substr($code, 5);
    $baseUrl = rtrim(env('APP_URL'), '/');
    $parsed = parse_url($baseUrl);
    if (!$parsed || !in_array($parsed['scheme'] ?? '', ['http', 'https'], true) || empty($parsed['host'])) {
        throw new TransferProblem(503, 'TRANSFER_NOT_CONFIGURED', '共有リンクの設定が完了していません。');
    }
    $url = $baseUrl . '/UI/Home/index.php#receive/' . $display;
    $qr = transfer_qr($url);

    $pdo->beginTransaction();
    try {
        // 1件でも本人の物でなければ、全部取りやめる。期限は24時間か、いちばん早く消える項目まで。
        $items = array_map(static fn(int $id): array => transfer_owner_item($pdo, $ownerId, $id, true), $ids);
        array_map(static fn(int $id) => transfer_revoke($pdo, $id), $ids);
        usort($items, static fn(array $a, array $b): int => new DateTimeImmutable($a['expires_at']) <=> new DateTimeImmutable($b['expires_at']));
        $stmt = $pdo->prepare(
            "INSERT INTO transfer_shares (code_hmac, expires_at)
             VALUES (?, LEAST(statement_timestamp() + interval '24 hours', CAST(? AS timestamptz)))
             RETURNING id, expires_at"
        );
        $stmt->execute([$hash, $items[0]['expires_at']]);
        $share = $stmt->fetch();
        $stmt = $pdo->prepare('INSERT INTO transfer_share_items (share_id, item_id) VALUES (?, ?)');
        foreach ($ids as $id) {
            $stmt->execute([$share['id'], $id]);
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
    return ['code' => $display, 'url' => $url, 'qr' => $qr, 'expiresAt' => $share['expires_at'], 'count' => count($ids)];
}

function transfer_stop_share(PDO $pdo, int $ownerId, int $id): void
{
    transfer_owner_item($pdo, $ownerId, $id); // 本人の物でなければ 404
    transfer_revoke($pdo, $id);
}

// 共有と持ち主の行の両方が有効なものだけを返す。$where は固定の文字列だけを渡す。
function transfer_shared_items(PDO $pdo, string $where, array $values): array
{
    $stmt = $pdo->prepare(
        "SELECT i.*, s.id AS share_id, LEAST(s.expires_at, i.expires_at) AS expires_at
         FROM transfer_shares s
         JOIN transfer_share_items si ON si.share_id = s.id
         JOIN transfer_items i ON i.id = si.item_id
         WHERE {$where} AND s.revoked_at IS NULL AND s.expires_at > now()
         AND i.deleted_at IS NULL AND i.expires_at > now()
         ORDER BY i.created_at, i.id"
    );
    $stmt->execute($values);
    $items = $stmt->fetchAll();
    if ($items === []) {
        transfer_share_invalid();
    }
    return $items;
}

function transfer_receive(PDO $pdo, int $userId, mixed $code): array
{
    if (!rate_limit_allow('transfer:receive:' . $userId)) {
        throw new TransferProblem(429, 'TOO_MANY_REQUESTS', '試行回数が多すぎます。15分ほど待ってからお試しください。');
    }
    $normalized = is_string($code) && strlen($code) <= 128 ? preg_replace('/[-\s]+/u', '', strtolower($code)) : null;
    if ($normalized === null || !preg_match('/\A[' . TRANSFER_CODE_ALPHABET . ']{10}\z/', $normalized)) {
        transfer_share_invalid();
    }
    $key = transfer_key();
    $items = transfer_shared_items($pdo, 's.code_hmac = ?', [hash_hmac('sha256', $normalized, $key)]);
    return ['items' => array_map(static function (array $item) use ($userId, $key): array {
        $result = transfer_public_item($item);
        if ($item['kind'] === 'file') {
            $target = $item['share_id'] . '.' . $item['id'];
            // 再ダウンロードはコード照合の回数に含めず、本人と共有先を縛った署名を検証する。
            $result['ticket'] = $target . '.' . hash_hmac('sha256', "download:{$userId}:{$target}", $key);
        }
        return $result;
    }, $items)];
}

function transfer_download_shared(PDO $pdo, int $userId, mixed $ticket): never
{
    $pattern = '/\A([1-9][0-9]{0,18})\.([1-9][0-9]{0,18})\.([a-f0-9]{64})\z/';
    if (!is_string($ticket) || !preg_match($pattern, $ticket, $matches)) {
        transfer_share_invalid();
    }
    [, $shareId, $itemId, $signature] = $matches;
    $expected = hash_hmac('sha256', "download:{$userId}:{$shareId}.{$itemId}", transfer_key());
    if (!hash_equals($expected, $signature)) {
        transfer_share_invalid();
    }
    transfer_send_file(transfer_shared_items($pdo, 's.id = ? AND i.id = ?', [$shareId, $itemId])[0]);
}
