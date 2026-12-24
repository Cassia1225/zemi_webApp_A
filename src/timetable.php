<?php
declare(strict_types=1);

/** 本人の年度を、画面の並び順で返す */
function timetable_years(PDO $pdo, int $userId): array
{
    $years = $pdo->prepare(
        'SELECT academic_year AS year, display_name AS name
           FROM timetable_years WHERE user_id = ?
          ORDER BY sort_order NULLS LAST, academic_year'
    );
    $years->execute([$userId]);
    return $years->fetchAll();
}

/** 設定で選んだ「今の年度とQ」。未設定か、その年度が時間割から消えていれば null */
function timetable_current(array $user, array $years): ?array
{
    if (!in_array($user['current_year'], array_column($years, 'year'), true) || $user['current_quarter'] === null) {
        return null;
    }
    return ['year' => $user['current_year'], 'quarter' => $user['current_quarter']];
}

/** DBの値を画面用に読み出す。必ず対象ユーザーの行だけを取得する。 */
function timetable_state(PDO $pdo, int $userId): array
{
    $courses = $pdo->prepare(
        'SELECT c.academic_year AS year, c.quarter, c.day_of_week AS day, c.period,
                c.series_id AS "seriesId", c.subject_name AS name,
                COALESCE(t.name, \'\') AS teacher, COALESCE(r.name, \'\') AS room, c.color, c.memo
           FROM courses c
           LEFT JOIN teachers t ON (t.user_id, t.id) = (c.user_id, c.teacher_id)
           LEFT JOIN classrooms r ON (r.user_id, r.id) = (c.user_id, c.classroom_id)
          WHERE c.user_id = ?
          ORDER BY c.academic_year, c.quarter, c.day_of_week, c.period'
    );
    $courses->execute([$userId]);

    $state = ['years' => timetable_years($pdo, $userId), 'courses' => $courses->fetchAll()];
    $state['revision'] = hash('sha256', json_encode($state, JSON_THROW_ON_ERROR));
    return $state;
}

function timetable_slot(array $course): string
{
    return $course['year'] . ':' . $course['quarter'] . ':' . $course['day'] . ':' . $course['period'];
}

function timetable_number(mixed $value, int $min, int $max): int
{
    if (!is_int($value) || $value < $min || $value > $max) {
        throw new InvalidArgumentException('年度・クォーター・曜日・時限を確認してください。');
    }
    return $value;
}

function timetable_text(mixed $value, int $max, bool $required = false): string
{
    if (!is_string($value) || str_contains($value, "\0")) {
        throw new InvalidArgumentException('入力内容を確認してください。');
    }
    $value = trim($value);
    if (mb_strlen($value) > $max || ($required && !preg_match('/\S/u', $value))) {
        throw new InvalidArgumentException('講義名が空欄か、入力が長すぎます。');
    }
    return $value;
}

/** 一覧の形と登録位置を検証し、年度・コマごとの比較に使えるようにする。 */
function timetable_validate(mixed $input): array
{
    $years = $input['years'] ?? null;
    $courses = $input['courses'] ?? null;
    $revision = $input['revision'] ?? null;
    if (!is_array($years) || !array_is_list($years) || count($years) > 101
        || !is_array($courses) || !array_is_list($courses) || count($courses) > 14544
        || !is_string($revision) || !preg_match('/^[a-f0-9]{64}$/D', $revision)) {
        throw new InvalidArgumentException('時間割の形式を確認してください。');
    }

    $yearNames = [];
    foreach ($years as $row) {
        $year = timetable_number($row['year'] ?? null, 2000, 2100);
        if (array_key_exists($year, $yearNames)) {
            throw new InvalidArgumentException('年度が重複しています。');
        }
        $yearNames[$year] = timetable_text($row['name'] ?? null, 120);
    }

    $slots = [];
    foreach ($courses as $row) {
        $course = [
            'year' => timetable_number($row['year'] ?? null, 2000, 2100),
            'quarter' => timetable_number($row['quarter'] ?? null, 1, 4),
            'day' => timetable_number($row['day'] ?? null, 1, 6),
            'period' => timetable_number($row['period'] ?? null, 1, 6),
            'seriesId' => timetable_text($row['seriesId'] ?? null, 36, true),
            'name' => timetable_text($row['name'] ?? null, 200, true),
            'teacher' => timetable_text($row['teacher'] ?? '', 120),
            'room' => timetable_text($row['room'] ?? '', 120),
            'color' => timetable_text($row['color'] ?? null, 7, true),
            'memo' => timetable_text($row['memo'] ?? '', 2000),
        ];
        if (!isset($yearNames[$course['year']])
            || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iD', $course['seriesId'])
            || !preg_match('/^#[a-f0-9]{6}$/iD', $course['color'])) {
            throw new InvalidArgumentException('講義の年度・色を確認してください。');
        }
        $key = timetable_slot($course);
        if (isset($slots[$key])) {
            throw new InvalidArgumentException('同じクォーター・曜日・時限に講義が重複しています。');
        }
        $slots[$key] = $course;
    }
    return [$revision, $yearNames, $slots];
}

/** 講師名・教室名の入力を、本人の候補一覧と結び付ける。 */
function timetable_candidate(PDO $pdo, int $userId, string $table, string $name): ?int
{
    if ($name === '') {
        return null;
    }
    // テーブル名はこのファイルで定義した呼び出し元からのみ渡す。
    $statement = $pdo->prepare("SELECT id FROM {$table} WHERE user_id = ? AND name = ? ORDER BY id LIMIT 1");
    $statement->execute([$userId, $name]);
    $id = $statement->fetchColumn();
    if ($id === false) {
        $statement = $pdo->prepare("INSERT INTO {$table} (user_id, name) VALUES (?, ?) RETURNING id");
        $statement->execute([$userId, $name]);
        $id = $statement->fetchColumn();
    }
    return (int) $id;
}

/** 保存済みの内容と比較し、変更のあった年度・コマだけを書き込む。 */
function timetable_write(PDO $pdo, int $userId, array $current, array $years, array $slots): void
{
    $savedYears = array_column($current['years'], 'name', 'year');
    $removeYear = $pdo->prepare('DELETE FROM timetable_years WHERE user_id = ? AND academic_year = ?');
    foreach (array_diff_key($savedYears, $years) as $year => $name) {
        $removeYear->execute([$userId, $year]);
    }
    $upsertYear = $pdo->prepare(
        'INSERT INTO timetable_years (user_id, academic_year, display_name, sort_order) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, academic_year) DO UPDATE
         SET display_name = EXCLUDED.display_name, sort_order = EXCLUDED.sort_order
         WHERE (timetable_years.display_name, timetable_years.sort_order)
            IS DISTINCT FROM (EXCLUDED.display_name, EXCLUDED.sort_order)'
    );
    $position = 0;
    foreach ($years as $year => $name) {
        $upsertYear->execute([$userId, $year, $name, $position++]);
    }

    $savedSlots = [];
    foreach ($current['courses'] as $course) {
        $savedSlots[timetable_slot($course)] = $course;
    }

    $removeCourse = $pdo->prepare(
        'DELETE FROM courses WHERE user_id = ? AND academic_year = ? AND quarter = ? AND day_of_week = ? AND period = ?'
    );
    foreach (array_diff_key($savedSlots, $slots) as $course) {
        if (isset($years[$course['year']])) {
            $removeCourse->execute([$userId, $course['year'], $course['quarter'], $course['day'], $course['period']]);
        }
    }

    $saveCourse = $pdo->prepare(
        'INSERT INTO courses (user_id, academic_year, quarter, day_of_week, period, series_id,
                             subject_name, teacher_id, classroom_id, color, memo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT ON CONSTRAINT courses_unique_slot DO UPDATE SET
            series_id = EXCLUDED.series_id, subject_name = EXCLUDED.subject_name,
            teacher_id = EXCLUDED.teacher_id, classroom_id = EXCLUDED.classroom_id,
            color = EXCLUDED.color, memo = EXCLUDED.memo'
    );
    foreach ($slots as $key => $course) {
        if (($savedSlots[$key] ?? null) === $course) {
            continue;
        }
        $saveCourse->execute([
            $userId, $course['year'], $course['quarter'], $course['day'], $course['period'],
            $course['seriesId'], $course['name'],
            timetable_candidate($pdo, $userId, 'teachers', $course['teacher']),
            timetable_candidate($pdo, $userId, 'classrooms', $course['room']),
            $course['color'], $course['memo'],
        ]);
    }
}
