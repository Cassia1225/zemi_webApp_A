<?php
declare(strict_types=1);

// 時間割の共有。相手は users.public_share_id（12文字）で指定する。メール確認済みの人だけが対象

const SHARE_ID_PATTERN = '/^[a-hjkmnp-z2-9]{12}$/D';

/** 共有用IDの書式を確かめ、小文字にそろえる。書式違いは null */
function share_id_normalize(mixed $value): ?string
{
    if (!is_string($value)) {
        return null;
    }
    $id = strtolower(trim($value));
    return preg_match(SHARE_ID_PATTERN, $id) === 1 ? $id : null;
}

/** 共有用IDから相手を探す（確認済みのアカウントだけ） */
function share_find_user(PDO $pdo, string $shareId): ?array
{
    $stmt = $pdo->prepare(
        'SELECT id, public_share_id, display_name FROM users
          WHERE public_share_id = ? AND email_verified_at IS NOT NULL'
    );
    $stmt->execute([$shareId]);
    return $stmt->fetch() ?: null;
}

/** 自分が見せている相手と、自分に見せてくれている人 */
function share_lists(PDO $pdo, int $userId): array
{
    $to = $pdo->prepare(
        'SELECT u.public_share_id AS "shareId", u.display_name AS name, s.created_at AS since
           FROM timetable_shares s JOIN users u ON u.id = s.viewer_user_id
          WHERE s.owner_user_id = ? ORDER BY s.created_at DESC'
    );
    $to->execute([$userId]);
    $from = $pdo->prepare(
        'SELECT u.public_share_id AS "shareId", u.display_name AS name, s.created_at AS since
           FROM timetable_shares s JOIN users u ON u.id = s.owner_user_id
          WHERE s.viewer_user_id = ? ORDER BY s.created_at DESC'
    );
    $from->execute([$userId]);
    return ['sharingTo' => $to->fetchAll(), 'sharedWithMe' => $from->fetchAll()];
}

/**
 * 閲覧者に見せる時間割。本人用の timetable_state() はメモを読むので使わず、
 * 見せてよい列（年度・Q・曜日・時限・科目・講師・教室・色）だけを SELECT する。
 */
function share_timetable(PDO $pdo, int $ownerId): array
{
    $years = $pdo->prepare(
        'SELECT academic_year AS year, display_name AS name
           FROM timetable_years WHERE user_id = ?
          ORDER BY sort_order NULLS LAST, academic_year'
    );
    $years->execute([$ownerId]);
    $courses = $pdo->prepare(
        'SELECT c.academic_year AS year, c.quarter, c.day_of_week AS day, c.period,
                c.subject_name AS name, COALESCE(t.name, \'\') AS teacher,
                COALESCE(r.name, \'\') AS room, c.color
           FROM courses c
           LEFT JOIN teachers t ON (t.user_id, t.id) = (c.user_id, c.teacher_id)
           LEFT JOIN classrooms r ON (r.user_id, r.id) = (c.user_id, c.classroom_id)
          WHERE c.user_id = ?
          ORDER BY c.academic_year, c.quarter, c.day_of_week, c.period'
    );
    $courses->execute([$ownerId]);
    return ['years' => $years->fetchAll(), 'courses' => $courses->fetchAll()];
}
