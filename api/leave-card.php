<?php
declare(strict_types=1);
require_once __DIR__ . '/leave-limits.php';

const CARD_EARNED_POINTS = 'Earned Points';
const CARD_DEFAULT_CREDIT = '1.250';

function cardLeaveTypes(PDO $pdo, int $employeeId): array
{
    $types = $pdo->prepare('SELECT a.leave_type_id, a.days_allowed, t.name, t.points, t.deduct_from FROM employee_leave_types a
        JOIN leave_types t ON t.id=a.leave_type_id
        WHERE a.employee_id=? AND a.days_allowed>0 AND t.is_active=1 ORDER BY t.name');
    $types->execute([$employeeId]);
    return $types->fetchAll();
}

function cardWeekdays(string $start, string $end): int
{
    $first = new DateTimeImmutable($start, new DateTimeZone('UTC'));
    $last = new DateTimeImmutable($end, new DateTimeZone('UTC'));
    $length = $first->diff($last)->days + 1;
    $count = intdiv($length, 7) * 5;
    $weekday = (int)$first->format('N') - 1;
    for ($offset = 0; $offset < $length % 7; $offset++) {
        if (($weekday + $offset) % 7 < 5) $count++;
    }
    return $count;
}

function cardAllocations(array $body, array $types, ?array $existing, int $weekdays): array
{
    if (!$weekdays) reply(422, ['error' => 'Choose a period with at least one weekday.']);
    $requested = $body['allocations'] ?? [['name' => $body['particulars'], 'days' => $weekdays]];
    if (!is_array($requested) || !array_is_list($requested) || !$requested
        || ($requested[0]['name'] ?? null) !== $body['particulars']) {
        reply(422, ['error' => 'Choose the leave types for this entry.']);
    }
    $split = [];
    foreach ($requested as $item) {
        $name = $item['name'] ?? null;
        $days = $item['days'] ?? null;
        if (!is_string($name) || $name === CARD_EARNED_POINTS || isset($split[$name])
            || !is_int($days) || $days < 1 || $days > $weekdays) {
            reply(422, ['error' => 'Choose each type once and assign at least one whole weekday to it.']);
        }
        $split[$name] = $days;
    }
    if (array_sum($split) !== $weekdays) {
        reply(422, ['error' => "The leave types must cover exactly $weekdays weekdays."]);
    }
    if (!empty($existing['allocations'])) {
        $saved = json_decode($existing['allocations'], true, 512, JSON_THROW_ON_ERROR);
        if ($split === array_column($saved, 'days', 'name')) return $saved;
    }
    $assigned = array_column($types, null, 'name');
    $result = [];
    foreach ($split as $name => $days) {
        if (!isset($assigned[$name])) reply(422, ['error' => 'Choose only leave types assigned to this employee.']);
        $type = $assigned[$name];
        unset($type['days_allowed']);
        $result[] = $type + ['days' => $days];
    }
    return $result;
}

function deleteCardRecord(PDO $pdo, int $employeeId, array $body): never
{
    $entryId = filter_var($body['id'] ?? null, FILTER_VALIDATE_INT);
    $leaveId = filter_var($body['leave_id'] ?? null, FILTER_VALIDATE_INT);
    if (isset($body['id'])) {
        if ($entryId < 1) reply(422, ['error' => 'Select a valid card entry.']);
        $entry = $pdo->prepare('SELECT leave_id, vacation_earned, sick_earned FROM leave_card_entries WHERE id=? AND employee_id=?');
        $entry->execute([$entryId, $employeeId]);
        $row = $entry->fetch();
        if (!$row) reply(404, ['error' => 'Leave card entry not found.']);
        if (isset($body['leave_id']) && (!$leaveId || $leaveId !== (int)$row['leave_id'])) {
            reply(409, ['error' => 'The linked leave has changed. Refresh the card and try again.']);
        }
        $leaveId = (int)$row['leave_id'];
        if (cardUnits($row['vacation_earned']) || cardUnits($row['sick_earned'])) {
            checkLeaveLimits($pdo, $employeeId, [], null, null, [], [], $entryId);
        }
        $delete = $pdo->prepare('DELETE FROM leave_card_entries WHERE id=? AND employee_id=?');
        $delete->execute([$entryId, $employeeId]);
    } elseif ($leaveId < 1) {
        reply(422, ['error' => 'Select a leave record to delete.']);
    }

    if ($leaveId) {
        $delete = $pdo->prepare('DELETE FROM employee_leaves WHERE id=? AND employee_id=?
            AND NOT EXISTS (SELECT 1 FROM leave_card_entries WHERE leave_id=?)');
        $delete->execute([$leaveId, $employeeId, $leaveId]);
        if (!$delete->rowCount()) {
            $pdo->rollBack();
            reply(409, ['error' => 'Leave unavailable or changed. Refresh the card and try again.']);
        }
    }
    $pdo->commit();
    reply(200, ['message' => 'Leave record deleted.']);
}

function handleLeaveCard(string $method, array $user, ?array $newLeave = null): never
{
    if (!in_array($method, ['GET', 'POST', 'PATCH', 'DELETE'], true)) {
        reply(405, ['error' => 'Unsupported leave card method.']);
    }
    $body = $method === 'GET' ? $_GET : ($newLeave ?? input());
    $employeeId = filter_var($body['employee_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$employeeId || $employeeId < 1) reply(422, ['error' => 'Select an employee.']);

    $pdo = db();
    if ($method !== 'GET') beginLeaveWrite($pdo, $employeeId);
    $employee = $pdo->prepare("SELECT e.id FROM employee_records e LEFT JOIN users u ON u.employee_id=e.id
        WHERE e.id=? AND (u.id IS NULL OR u.role='employee')" . ($newLeave ? " AND e.employment_status='active'" : ''));
    $employee->execute([$employeeId]);
    if (!$employee->fetch()) reply(404, ['error' => 'Employee not found.']);

    if ($method === 'DELETE') deleteCardRecord($pdo, $employeeId, $body);

    if ($method === 'GET') {
        $query = $pdo->prepare('SELECT * FROM leave_card_entries WHERE employee_id=? ORDER BY id');
        $query->execute([$employeeId]);
        $entries = $query->fetchAll();
        foreach ($entries as $index => $row) {
            if ($row['allocations'] !== null) {
                $entries[$index]['allocations'] = json_decode($row['allocations'], true, 512, JSON_THROW_ON_ERROR);
            }
        }
        $history = $pdo->prepare('SELECT * FROM leave_card_history WHERE employee_id=? ORDER BY source_row');
        $history->execute([$employeeId]);
        $types = cardLeaveTypes($pdo, $employeeId);
        reply(200, [
            'entries' => $entries,
            'history' => $history->fetchAll(),
            'particulars' => array_values(array_unique([CARD_EARNED_POINTS, ...array_column($types, 'name')])),
            'leave_types' => $types,
            'default_credit' => CARD_DEFAULT_CREDIT
        ]);
    }

    $types = cardLeaveTypes($pdo, $employeeId);
    $entryId = $existing = $allocations = null;
    $leaveId = $body['leave_id'] ?? null;
    if ($method === 'PATCH') {
        $entryId = filter_var($body['id'] ?? null, FILTER_VALIDATE_INT);
        $entry = $pdo->prepare('SELECT leave_id, particulars, start_date, end_date, allocations, vacation_earned, sick_earned
            FROM leave_card_entries WHERE id=? AND employee_id=?');
        $entry->execute([$entryId, $employeeId]);
        $existing = $entry->fetch();
        if (!$existing) reply(404, ['error' => 'Leave card entry not found.']);
        $leaveId = $existing['leave_id'];
    }

    $start = $end = $particulars = $remarks = null;
    $record = $newLeave;
    $keepLegacy = false;
    if ($leaveId !== null) {
        $leaveId = filter_var($leaveId, FILTER_VALIDATE_INT);
        $leave = $pdo->prepare('SELECT leave_type, start_date, end_date FROM employee_leaves WHERE id=? AND employee_id=?');
        $leave->execute([$leaveId, $employeeId]);
        $record = $leave->fetch();
        if (!$record) reply(404, ['error' => 'Leave record not found for this employee.']);
    } elseif ($record === null) {
        $start = (string)($body['start_date'] ?? '');
        $end = (string)($body['end_date'] ?? '') ?: $start;
        foreach ([$start, $end] as $date) {
            if (!preg_match('/^[1-9]\d{3}-\d{2}-\d{2}$/D', $date)
                || DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') !== $date) {
                reply(422, ['error' => 'Enter a valid period.']);
            }
        }
        if ($end < $start) reply(422, ['error' => 'End date must be on or after the start date.']);
        $particulars = trim((string)($body['particulars'] ?? ''));
        $remarks = trim((string)($body['remarks'] ?? ''));
        if ($particulars === '' || strlen($particulars) > 255 || strlen($remarks) > 65535) {
            reply(422, ['error' => 'Select particulars and check the length of the remarks.']);
        }
        $sameType = $particulars === ($existing['particulars'] ?? null);
        $keepLegacy = $sameType && !$existing['allocations'] && !isset($body['allocations'])
            && $start === $existing['start_date'] && $end === $existing['end_date'];
        if ($particulars === CARD_EARNED_POINTS) {
            if (!empty($body['allocations'])) reply(422, ['error' => 'Record earned points separately from leave.']);
            if (!$sameType) {
                $body['vacation_earned'] ??= CARD_DEFAULT_CREDIT;
                $body['sick_earned'] ??= CARD_DEFAULT_CREDIT;
            }
        }
    }

    $periodStart = $record['start_date'] ?? $start;
    $periodEnd = $record['end_date'] ?? $end;
    $parts = [];
    if ($particulars !== CARD_EARNED_POINTS) {
        $weekdays = cardWeekdays($periodStart, $periodEnd);
        if (isset($record) && !empty($existing['allocations'])) {
            $parts = json_decode($existing['allocations'], true, 512, JSON_THROW_ON_ERROR);
        } else {
            $selection = isset($record) ? ['particulars' => $record['leave_type']] : $body;
            $parts = cardAllocations($selection, $types, $existing, $weekdays);
        }
        if (!$keepLegacy) {
            $allocations = json_encode($parts, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            foreach (cardCharges($parts) as $category => $charge) {
                if (!array_key_exists($category . '_paid', $body)) $body[$category . '_paid'] = cardPoints($charge);
            }
        }
        foreach (['vacation_earned', 'sick_earned'] as $field) {
            $body[$field] = ($existing['particulars'] ?? null) === $particulars ? ($existing[$field] ?? null) : null;
        }
    }

    $days = [];
    foreach (['vacation_earned', 'vacation_paid', 'vacation_unpaid', 'sick_earned', 'sick_paid', 'sick_unpaid'] as $field) {
        $value = $body[$field] ?? '';
        if ($value === '') {
            $days[$field] = null;
        } elseif (is_scalar($value) && !is_bool($value) && preg_match('/^(?:\d{1,6}(?:\.\d{1,3})?|\.\d{1,3})$/D', (string)$value)) {
            $days[$field] = (string)$value;
        } else {
            reply(422, ['error' => 'Enter nonnegative days with up to three decimal places.']);
        }
    }
    checkLeaveLimits($pdo, $employeeId, $types, $periodStart, $periodEnd, $parts, $days, $entryId, $leaveId);
    $values = [$start, $end, $particulars, $allocations, $remarks, ...array_values($days), $user['id'], $employeeId];
    if ($method === 'PATCH') {
        $update = $pdo->prepare('UPDATE leave_card_entries SET start_date=?, end_date=?, particulars=?, allocations=?, remarks=?,
            vacation_earned=?, vacation_paid=?, vacation_unpaid=?, sick_earned=?, sick_paid=?, sick_unpaid=?,
            updated_by=? WHERE employee_id=? AND id=?');
        $update->execute([...$values, $entryId]);
        $pdo->commit();
        reply(200, ['id' => $entryId]);
    }
    if ($newLeave !== null) {
        $absence = $pdo->prepare('INSERT INTO employee_leaves (employee_id, created_by, leave_type, start_date, end_date, reason)
            VALUES (?, ?, ?, ?, ?, ?)');
        $absence->execute([$employeeId, $user['id'], $newLeave['leave_type'], $periodStart, $periodEnd, $newLeave['reason']]);
        $leaveId = (int)$pdo->lastInsertId();
    }
    try {
        $insert = $pdo->prepare('INSERT INTO leave_card_entries (start_date, end_date, particulars, allocations, remarks,
            vacation_earned, vacation_paid, vacation_unpaid, sick_earned, sick_paid, sick_unpaid, updated_by, employee_id, leave_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $insert->execute([...$values, $leaveId]);
    } catch (PDOException $error) {
        $pdo->rollBack();
        if (($error->errorInfo[1] ?? null) === 1062) reply(409, ['error' => 'This leave already has a card entry. Refresh to edit it.']);
        throw $error;
    }
    $result = ['id' => (int)$pdo->lastInsertId()];
    if ($newLeave !== null) {
        $leave = $pdo->prepare(employeeLeaveRow() . ' WHERE l.id=?');
        $leave->execute([$leaveId]);
        $result = ['leave' => $leave->fetch()];
    }
    $pdo->commit();
    reply(201, $result);
}
