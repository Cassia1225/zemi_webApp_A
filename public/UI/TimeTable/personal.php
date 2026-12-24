<?php
declare(strict_types=1);

// 本人の時間割の読み込み(GET)と保存(POST)、時間割の共有(送信/受信)。返し方は src/api.php の形にそろえる
//
//   GET  ?box=inbox      受信箱(相手 × 年度ごとに1件。4Q分が一度に届いても1件)
//   GET  ?box=sent       送信済み(取り消し用。同じく 相手 × 年度ごとに1件)
//   GET  ?box=contacts   自分の共有IDと、送信先に使える相手のリスト
//   POST ?action=send           {to:[シェアID…], items:[{year, quarters:[1〜4…]}…]} 送った時点の写しを渡す(年度ごとに別のQを選べる)
//   POST ?action=delete         {box:'inbox'|'sent', peer, year} 受信側は削除、送信側は取り消し(どちらも双方から消える)
//   POST ?action=removeContact  {shareId} 相手リストから外す(shareId = シェアID)
//   上のどれでもない GET / POST は、これまでどおり本人の時間割の読み込み・保存

require __DIR__ . '/../../../src/bootstrap.php';
require __DIR__ . '/../../../src/timetable.php';

const SHARE_ID_PATTERN = '/^[a-z0-9]{12}$/D'; // users.public_share_id の形(Register.php の new_share_id)
const SHARE_DAYS = 30;                        // 送ってから自動で消えるまでの日数
const SHARE_MAX_RECIPIENTS = 50;              // 1回に送れる相手の人数
const SHARE_MAX_QUARTERS = 99;                // 宛先1人あたりに送る件数(選んだ年度・Qの合計)の上限

/** 共有IDの入力を整える。形が違えば null */
function share_id(mixed $value): ?string
{
    $id = is_string($value) ? strtolower(trim($value)) : '';
    return preg_match(SHARE_ID_PATTERN, $id) === 1 ? $id : null;
}

/** 受信箱・送信済みの一覧。同じ相手・同じ年度のQを1件にまとめる */
function share_list(PDO $pdo, int $userId, string $box): array
{
    // 列名は固定の2通りだけ。利用者の入力は入れない
    [$mine, $peer] = $box === 'inbox' ? ['recipient_id', 'sender_id'] : ['sender_id', 'recipient_id'];
    $courses = $box === 'inbox' ? 's.courses' : "'[]'::jsonb";
    $stmt = $pdo->prepare(
        "SELECT p.public_share_id AS peer, p.display_name AS name, s.academic_year AS year, s.quarter,
                s.year_name AS year_name, {$courses} AS courses,
                -- 秒は切り捨てる(四捨五入だと、送った直後に「あと31日」と出ることがある)
                floor(EXTRACT(EPOCH FROM s.sent_at))::bigint AS sent, floor(EXTRACT(EPOCH FROM s.expires_at))::bigint AS expires
           FROM timetable_shares s
           JOIN users p ON p.id = s.{$peer}
          WHERE s.{$mine} = ? AND s.expires_at > now()
          ORDER BY s.sent_at DESC, s.quarter"
    );
    $stmt->execute([$userId]);

    $items = [];
    foreach ($stmt->fetchAll() as $row) {
        $key = $row['peer'] . ':' . $row['year'];
        $item = $items[$key] ?? [
            'peer' => $row['peer'],
            'name' => $row['name'],       // 相手の「今の」表示名。メールアドレスは出さない
            'year' => (int) $row['year'],
            'yearName' => $row['year_name'],
            'sent' => 0,
            'expires' => PHP_INT_MAX,
            'quarters' => [],
        ];
        $item['sent'] = max($item['sent'], (int) $row['sent']);          // 一番新しい送信日時
        $item['expires'] = min($item['expires'], (int) $row['expires']); // 一番早く消える日時
        $item['quarters'][] = [
            'quarter' => (int) $row['quarter'],
            'courses' => json_decode((string) $row['courses'], true) ?: [],
        ];
        $items[$key] = $item;
    }
    foreach ($items as &$item) {
        usort($item['quarters'], fn(array $a, array $b): int => $a['quarter'] <=> $b['quarter']);
    }
    unset($item);
    $items = array_values($items);
    usort($items, fn(array $a, array $b): int => $b['sent'] <=> $a['sent']);
    return $items;
}

/** 自分の共有IDと、相手リスト(新しい順) */
function share_contacts(PDO $pdo, array $me): array
{
    $stmt = $pdo->prepare(
        'SELECT u.public_share_id AS "shareId", u.display_name AS name
           FROM timetable_share_contacts c JOIN users u ON u.id = c.contact_id
          WHERE c.user_id = ? ORDER BY c.added_at DESC'
    );
    $stmt->execute([$me['id']]);
    return [
        'me' => ['shareId' => $me['public_share_id'], 'name' => $me['display_name']],
        'contacts' => $stmt->fetchAll(),
    ];
}

/**
 * 時間割を送る。送る中身は、送信者本人のDBからここで作る(画面から受け取らない)。
 * 相手ごとに結果を返す。存在しない・自分宛て・回数制限などは、その相手だけ失敗にして続ける
 */
function share_send(PDO $pdo, array $me, array $input): array
{
    $to = $input['to'] ?? null;
    $items = $input['items'] ?? null;
    if (!is_array($to) || !array_is_list($to) || $to === [] || count($to) > SHARE_MAX_RECIPIENTS) {
        throw new InvalidArgumentException('送信先は1〜' . SHARE_MAX_RECIPIENTS . '人で指定してください。');
    }
    if (!is_array($items) || !array_is_list($items) || $items === [] || count($items) > 101) {
        throw new InvalidArgumentException('送る年度とクォーターを1つ以上選んでください。');
    }
    // 年度ごとの送るQ [年度 => [Q…]]。同じ年度が複数あれば、Qをまとめる
    $picks = [];
    foreach ($items as $item) {
        $quarters = is_array($item) ? ($item['quarters'] ?? null) : null;
        if (!is_array($quarters) || !array_is_list($quarters) || $quarters === [] || count($quarters) > 4) {
            throw new InvalidArgumentException('送るクォーターを1つ以上選んでください。');
        }
        $year = timetable_number($item['year'] ?? null, 2000, 2100);
        foreach ($quarters as $quarter) {
            $picks[$year][timetable_number($quarter, 1, 4)] = true;
        }
    }
    ksort($picks);
    $total = 0;
    foreach ($picks as $year => $quarters) {
        ksort($quarters);
        $picks[$year] = array_keys($quarters);
        $total += count($quarters);
    }
    if ($total > SHARE_MAX_QUARTERS) {
        throw new InvalidArgumentException('1人に送れるのは、年度とクォーターの合計で' . SHARE_MAX_QUARTERS . '件までです。');
    }

    // 送る内容:本人の時間割のうち、選んだ年度・Qの講義(講義がないQは空のまま送る。メモ・seriesId は含めない)
    $state = timetable_state($pdo, (int) $me['id']);
    $yearNames = array_column($state['years'], 'name', 'year');
    $byYearQuarter = [];
    foreach ($picks as $year => $quarters) {
        if (!array_key_exists($year, $yearNames)) {
            throw new InvalidArgumentException('その年度の時間割がありません。');
        }
        $byYearQuarter[$year] = array_fill_keys($quarters, []);
    }
    foreach ($state['courses'] as $course) {
        $y = (int) $course['year'];
        $q = (int) $course['quarter'];
        if (isset($byYearQuarter[$y][$q])) {
            $byYearQuarter[$y][$q][] = [
                'day' => (int) $course['day'], 'period' => (int) $course['period'], 'name' => $course['name'],
                'teacher' => $course['teacher'], 'room' => $course['room'], 'color' => $course['color'],
            ];
        }
    }

    // 1. 相手を探す(トランザクションの外。回数制限の記録が、あとの巻き戻しで消えないように)
    $find = $pdo->prepare(
        'SELECT id, display_name FROM users WHERE public_share_id = ? AND email_verified_at IS NOT NULL ORDER BY id LIMIT 1'
    );
    $results = [];
    $targets = [];
    foreach (array_unique(array_map(fn($v) => is_string($v) ? $v : '', $to)) as $raw) {
        $shareId = share_id($raw);
        $label = mb_substr(trim($raw), 0, 40);
        if ($shareId === null) {
            $results[] = ['shareId' => $label, 'ok' => false, 'message' => 'シェアIDの形式が正しくありません。'];
        } elseif ($shareId === $me['public_share_id']) {
            $results[] = ['shareId' => $shareId, 'ok' => false, 'message' => '自分自身には送れません。'];
        } else {
            $find->execute([$shareId]);
            $user = $find->fetch();
            if ($user) {
                $targets[$shareId] = $user;
            } elseif (!rate_limit_allow('share_lookup:' . $me['id'])) {
                // 見つからない確認が続いたときだけ数える(IDの総当たりを防ぐ)
                $results[] = ['shareId' => $shareId, 'ok' => false, 'message' => 'シェアIDの確認の回数が多すぎます。15分ほど待ってからお試しください。'];
            } else {
                $results[] = ['shareId' => $shareId, 'ok' => false, 'message' => 'シェアIDが見つかりません。'];
            }
        }
    }

    // 2. 見つかった相手に、まとめて保存する(同じ相手・年度・Qは上書きして、残り日数を30日に戻す)
    $upsert = $pdo->prepare(
        "INSERT INTO timetable_shares (sender_id, recipient_id, academic_year, quarter, year_name, courses, sent_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?::jsonb, now(), now() + make_interval(days => ?))
         ON CONFLICT ON CONSTRAINT timetable_shares_unique DO UPDATE SET
            year_name = EXCLUDED.year_name, courses = EXCLUDED.courses,
            sent_at = EXCLUDED.sent_at, expires_at = EXCLUDED.expires_at"
    );
    $remember = $pdo->prepare(
        'INSERT INTO timetable_share_contacts (user_id, contact_id) VALUES (?, ?)
         ON CONFLICT (user_id, contact_id) DO UPDATE SET added_at = now()'
    );
    $sent = 0;
    $pdo->beginTransaction();
    foreach ($targets as $shareId => $user) {
        foreach ($picks as $year => $quarters) {
            foreach ($quarters as $quarter) {
                $upsert->execute([
                    $me['id'], $user['id'], $year, $quarter, $yearNames[$year],
                    json_encode($byYearQuarter[$year][$quarter], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), SHARE_DAYS,
                ]);
            }
        }
        $remember->execute([$me['id'], $user['id']]); // 送れた相手だけを相手リストに入れる
        $results[] = ['shareId' => $shareId, 'ok' => true, 'name' => $user['display_name']];
        $sent++;
    }
    $pdo->commit();

    // ときどき、期限から1日過ぎた共有を消す(表が増え続けないように。失敗しても送信は成功のまま)
    if (random_int(1, 50) === 1) {
        try {
            $pdo->exec("DELETE FROM timetable_shares WHERE ctid IN (SELECT ctid FROM timetable_shares WHERE expires_at < now() - interval '1 day' LIMIT 500)");
        } catch (Throwable $e) {
            error_log('share cleanup: ' . $e->getMessage());
        }
    }
    return ['sent' => $sent, 'results' => $results];
}

/** 相手 × 年度の共有を消す。受信側の削除も、送信側の取り消しも、同じ行が消える */
function share_delete(PDO $pdo, int $userId, array $input): array
{
    $box = $input['box'] ?? null;
    $peer = share_id($input['peer'] ?? null);
    $year = timetable_number($input['year'] ?? null, 2000, 2100);
    if (!in_array($box, ['inbox', 'sent'], true) || $peer === null) {
        throw new InvalidArgumentException('削除する共有を確認してください。');
    }
    [$mine, $other] = $box === 'inbox' ? ['recipient_id', 'sender_id'] : ['sender_id', 'recipient_id'];
    $stmt = $pdo->prepare(
        "DELETE FROM timetable_shares
          WHERE {$mine} = ? AND academic_year = ?
            AND {$other} = (SELECT id FROM users WHERE public_share_id = ?)"
    );
    $stmt->execute([$userId, $year, $peer]);
    return ['deleted' => $stmt->rowCount()];
}

function share_remove_contact(PDO $pdo, int $userId, array $input): array
{
    $shareId = share_id($input['shareId'] ?? null);
    if ($shareId === null) {
        throw new InvalidArgumentException('相手のシェアIDを確認してください。');
    }
    $stmt = $pdo->prepare(
        'DELETE FROM timetable_share_contacts
          WHERE user_id = ? AND contact_id = (SELECT id FROM users WHERE public_share_id = ?)'
    );
    $stmt->execute([$userId, $shareId]);
    return ['deleted' => $stmt->rowCount()];
}

$me = require_login_api();
$userId = (int) $me['id'];
$method = api_allow_methods('GET', 'POST');
if ($method === 'POST') {
    require_csrf();
}
$csrfToken = csrf_token();
api_release_session();

$box = (string) ($_GET['box'] ?? '');
$action = (string) ($_GET['action'] ?? '');

$pdo = db();
try {
    // ----- 時間割の共有(送信/受信) -----
    if ($method === 'GET' && $box !== '') {
        match ($box) {
            'inbox', 'sent' => api_ok(share_list($pdo, $userId, $box)),
            'contacts' => api_ok(share_contacts($pdo, $me)),
            default => api_error(400, 'BAD_REQUEST', '対応していない操作です。'),
        };
    }
    if ($method === 'POST' && $action !== '') {
        $input = api_json_body();
        match ($action) {
            'send' => api_ok(share_send($pdo, $me, $input)),
            'delete' => api_ok(share_delete($pdo, $userId, $input)),
            'removeContact' => api_ok(share_remove_contact($pdo, $userId, $input)),
            default => api_error(400, 'BAD_REQUEST', '対応していない操作です。'),
        };
    }

    // ----- 本人の時間割の読み込み・保存 -----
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
    // shareId は送信/受信の画面で自分のIDを表示するため(共有用の表が未作成でも表示できる)
    // current は設定で選んだ今の年度とQ。画面が最初に開く場所に使う
    api_ok([
        'csrfToken' => $csrfToken,
        'shareId' => $me['public_share_id'],
        'current' => timetable_current($me, $state['years']),
    ] + $state);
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
