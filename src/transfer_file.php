<?php

declare(strict_types=1);

use Aws\S3\S3Client;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;

// 預けられるファイルの拡張子と MIME タイプ。画面の accept 属性もここから作る
const TRANSFER_OFFICE_TYPES = [
    'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'pptx' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];
const TRANSFER_MIME_TYPES = [
    'pdf' => 'application/pdf',
    'png' => 'image/png',
    'jpeg' => 'image/jpeg',
    'jpg' => 'image/jpeg',
    'gif' => 'image/gif',
    'txt' => 'text/plain',
] + TRANSFER_OFFICE_TYPES + [
    'zip' => 'application/zip',
];

function transfer_validate_upload(array $upload): array
{
    $error = $upload['error'] ?? null;
    if ($error === UPLOAD_ERR_INI_SIZE) {
        $fileLimit = ini_get('upload_max_filesize');
        throw new TransferProblem(413, 'FILE_TOO_LARGE', "サーバーが1ファイルを受け取れる上限（{$fileLimit}）を超えています。");
    }
    if ($error === UPLOAD_ERR_FORM_SIZE) {
        throw new TransferProblem(413, 'FILE_TOO_LARGE', 'ファイルは20MiBまで保存できます。');
    }
    $path = $upload['tmp_name'] ?? null;
    $name = $upload['name'] ?? null;
    if ($error !== UPLOAD_ERR_OK || !is_string($path) || !is_string($name) || !is_uploaded_file($path)) {
        throw new TransferProblem(422, 'INVALID_FILE', 'ファイルを選び直してください。');
    }
    $bytes = filesize($path);
    if ($bytes === false || $bytes === 0) {
        throw new TransferProblem(422, 'INVALID_FILE', '内容があるファイルを選んでください。');
    }
    if ($bytes > TRANSFER_MAX_FILE_BYTES) {
        throw new TransferProblem(413, 'FILE_TOO_LARGE', 'ファイルは20MiBまで保存できます。');
    }
    $name = basename(str_replace('\\', '/', $name));
    if (
        !mb_check_encoding($name, 'UTF-8') || mb_strlen($name, 'UTF-8') > 200 ||
        preg_match('/[\x00-\x1f\x7f]/', $name)
    ) {
        throw new TransferProblem(422, 'INVALID_FILE_NAME', 'ファイル名を200文字以内にしてください。');
    }

    $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $mime = TRANSFER_MIME_TYPES[$extension] ?? null;
    $detected = (new finfo(FILEINFO_MIME_TYPE))->file($path);
    $matches = match (true) {
        // 中身がプログラムや JSON の TXT は text/plain と出ないので、文字のデータかどうかだけを見る。
        // 1 バイトのファイルは finfo が判定できず binary と出るため、そのまま通す。
        $extension === 'txt' => $bytes === 1 || (new finfo(FILEINFO_MIME_ENCODING))->file($path) !== 'binary',
        isset(TRANSFER_OFFICE_TYPES[$extension]) => $detected === $mime || $detected === 'application/zip',
        default => $detected === $mime,
    };
    if ($mime === null || !$matches) {
        throw new TransferProblem(415, 'UNSUPPORTED_TYPE', 'ファイルの種類と拡張子を確認してください。');
    }
    return [$path, $name, $mime, $bytes];
}

function transfer_autoload(): void
{
    $file = __DIR__ . '/../vendor/autoload.php';
    if (!is_file($file)) {
        throw new TransferProblem(503, 'TRANSFER_NOT_CONFIGURED', '転送機能の準備が完了していません。');
    }
    require_once $file;
}

function transfer_r2(string $operation, string $key, array $options = []): Aws\Result
{
    transfer_autoload();

    $account = env('R2_ACCOUNT_ID');
    $bucket = env('R2_BUCKET');
    $access = env('R2_ACCESS_KEY_ID');
    $secret = env('R2_SECRET_ACCESS_KEY');
    if (!preg_match('/\A[a-f0-9]{32}\z/i', $account) || $bucket === '' || $access === '' || $secret === '') {
        throw new TransferProblem(503, 'TRANSFER_NOT_CONFIGURED', 'ファイル保存先の設定が完了していません。');
    }

    // 開発時だけ Cloudflare のローカル S3 互換エンドポイントを利用できる。
    $localEndpoint = env('APP_ENV') === 'local' ? env('R2_LOCAL_ENDPOINT') : '';
    if ($localEndpoint !== '' && !preg_match('~\Ahttp://(?:127\.0\.0\.1|localhost):[0-9]{1,5}(?:/cdn-cgi/local/r2/s3)?\z~', $localEndpoint)) {
        throw new TransferProblem(503, 'TRANSFER_NOT_CONFIGURED', 'ローカルの保存先を確認してください。');
    }

    try {
        $client = new S3Client([
            'version' => 'latest',
            'region' => 'auto',
            'endpoint' => $localEndpoint ?: "https://{$account}.r2.cloudflarestorage.com",
            'use_path_style_endpoint' => $localEndpoint !== '',
            'credentials' => ['key' => $access, 'secret' => $secret],
            'http' => ['connect_timeout' => 5, 'timeout' => 45],
            'retries' => 0,
            'request_checksum_calculation' => 'when_required',
            'response_checksum_validation' => 'when_required',
        ]);
        return $client->{$operation}(['Bucket' => $bucket, 'Key' => $key] + $options);
    } catch (Aws\Exception\AwsException $error) {
        error_log('Transfer: R2 ' . $operation . ' failed (' . ($error->getAwsErrorCode() ?? 'connection') . ')');
        throw new TransferProblem(502, 'STORAGE_ERROR', 'ファイル保存先と通信できませんでした。');
    }
}

function transfer_qr(string $url): string
{
    transfer_autoload();
    $renderer = new ImageRenderer(new RendererStyle(256, 4), new SvgImageBackEnd());
    return 'data:image/svg+xml;base64,' . base64_encode((new Writer($renderer))->writeString($url));
}

function transfer_send_file(array $item): never
{
    if ($item['kind'] !== 'file') {
        throw new TransferProblem(404, 'ITEM_NOT_FOUND', 'ファイルが見つかりません。');
    }
    $result = transfer_r2('getObject', $item['r2_key']);
    $stream = $result['Body'];
    $name = $item['file_name'];
    $fallback = 'download.' . strtolower(pathinfo($name, PATHINFO_EXTENSION));

    header('Content-Type: ' . $item['mime_type']);
    header('Content-Length: ' . $item['size_bytes']);
    header("Content-Disposition: attachment; filename=\"{$fallback}\"; filename*=UTF-8''" . rawurlencode($name));
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    header('Content-Security-Policy: sandbox');
    try {
        while (!$stream->eof()) {
            echo $stream->read(65536);
        }
    } catch (RuntimeException) {
        // 配信を始めた後で JSON を追記すると、壊れたファイルを渡してしまう。
        error_log('Transfer: download interrupted');
    } finally {
        $stream->close();
    }
    exit;
}
