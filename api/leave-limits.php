<?php
declare(strict_types=1);

function beginLeaveWrite(PDO $pdo, int $employeeId): void
{
    $pdo->beginTransaction();
    $lock = $pdo->prepare('SELECT id FROM employee_records WHERE id=? FOR UPDATE');
    $lock->execute([$employeeId]);
    if (!$lock->fetch()) reply(404, ['error' => 'Employee not found.']);
}

function cardUnits($value): int
{
    return (int)round((float)$value * 1000);
}

function cardPoints(int $units): string
{
    return number_format($units / 1000, 3, '.', '');
}

function cardCharges(array $allocations): array
{
    $charges = [];
    foreach ($allocations as $part) {
        $target = $part['deduct_from'];
        if ($target === 'none') continue;
        $charges[$target] = ($charges[$target] ?? 0) + cardUnits($part['points']) * $part['days'];
    }
    return $charges;
}

function cardAnnualDays(string $start, string $end, array $parts, array $names): array
{
    $result = [];
    $index = 0;
    $remaining = $parts[0]['days'];
    for ($year = (int)substr($start, 0, 4); $year <= (int)substr($end, 0, 4); $year++) {
        $count = cardWeekdays(max($start, "$year-01-01"), min($end, "$year-12-31"));
        while ($count > 0 && isset($parts[$index])) {
            $part = $parts[$index];
            $name = isset($part['leave_type_id']) ? ($names[$part['leave_type_id']] ?? null) : $part['name'];
            $used = min($count, $remaining);
            if ($name !== null) $result[$year][$name] = ($result[$year][$name] ?? 0) + $used;
            $count -= $used;
            $remaining -= $used;
            if (!$remaining) $remaining = $parts[++$index]['days'] ?? 0;
        }
    }
    return $result;
}

function checkLeaveLimits(PDO $pdo, int $employeeId, array $types, ?string $start, ?string $end,
    array $parts, array $amounts, ?int $entryId = null, ?int $leaveId = null): void
{
    $names = array_column($types, 'name', 'leave_type_id');
    $allowed = array_column($types, 'days_allowed', 'name');
    foreach ($parts as $part) {
        $assigned = isset($part['leave_type_id']) ? isset($names[$part['leave_type_id']]) : isset($allowed[$part['name']]);
        if (!$assigned) reply(422, ['error' => 'Choose a leave type currently assigned to this employee.']);
    }
    $requested = $parts ? cardAnnualDays($start, $end, $parts, $names) : [];
    $charges = cardCharges($parts);
    $balances = ['vacation' => 0, 'sick' => 0];
    $history = $pdo->prepare('SELECT vacation_balance, vacation_error, sick_balance, sick_error
        FROM leave_card_history WHERE employee_id=? ORDER BY source_row');
    $history->execute([$employeeId]);
    foreach ($history as $row) {
        foreach ($balances as $category => $balance) {
            if ($row[$category . '_error']) $balances[$category] = null;
            elseif ($row[$category . '_balance'] !== null) $balances[$category] = cardUnits($row[$category . '_balance']);
        }
    }

    $rows = $pdo->prepare('SELECT c.id, c.leave_id, COALESCE(l.start_date,c.start_date) AS start_date,
        COALESCE(l.end_date,c.end_date) AS end_date, COALESCE(l.leave_type,c.particulars) AS name,
        c.allocations, c.vacation_earned, c.vacation_paid, c.sick_earned, c.sick_paid
        FROM leave_card_entries c LEFT JOIN employee_leaves l ON l.id=c.leave_id WHERE c.employee_id=?
        UNION ALL
        SELECT NULL, l.id, l.start_date, l.end_date, l.leave_type, NULL, NULL, NULL, NULL, NULL
        FROM employee_leaves l LEFT JOIN leave_card_entries c ON c.leave_id=l.id
        WHERE l.employee_id=? AND c.id IS NULL');
    $rows->execute([$employeeId, $employeeId]);
    $used = $previous = [];
    foreach ($rows as $row) {
        if (($entryId && (int)$row['id'] === $entryId) || ($leaveId && (int)$row['leave_id'] === $leaveId)) {
            $previous = $row;
            continue;
        }
        foreach ($balances as $category => $balance) {
            if ($balance !== null) {
                $balances[$category] += cardUnits($row[$category . '_earned']) - cardUnits($row[$category . '_paid']);
            }
        }
        if (!$requested || $row['name'] === CARD_EARNED_POINTS || $row['end_date'] < substr($start, 0, 4) . '-01-01'
            || $row['start_date'] > substr($end, 0, 4) . '-12-31') continue;
        $saved = $row['allocations'] ? json_decode($row['allocations'], true, 512, JSON_THROW_ON_ERROR)
            : [['name' => $row['name'], 'days' => cardWeekdays($row['start_date'], $row['end_date'])]];
        foreach (cardAnnualDays($row['start_date'], $row['end_date'], $saved, $names) as $year => $counts) {
            foreach ($counts as $name => $days) $used[$year][$name] = ($used[$year][$name] ?? 0) + $days;
        }
    }
    foreach ($requested as $year => $counts) {
        foreach ($counts as $name => $days) {
            $left = max(0, $allowed[$name] - ($used[$year][$name] ?? 0));
            if ($days > $left) {
                $unit = $left === 1 ? 'day' : 'days';
                reply(422, ['error' => "$name has $left $unit left in $year. You requested $days."]);
            }
        }
    }
    foreach ($balances as $category => $balance) {
        $earned = cardUnits($amounts[$category . '_earned'] ?? null);
        $paid = cardUnits($amounts[$category . '_paid'] ?? null);
        $required = max($charges[$category] ?? 0, $paid);
        $label = ucfirst($category);
        if ($required > 0 && $balance === null) {
            reply(422, ['error' => "Review the imported $label balance before recording paid leave."]);
        }
        if ($required > 0 && $required > $balance + $earned) {
            reply(422, ['error' => "Insufficient $label balance. Available " . cardPoints($balance + $earned)
                . ', required ' . cardPoints($required) . '.']);
        }
        if ($balance !== null && $earned < cardUnits($previous[$category . '_earned'] ?? null) && $balance + $earned < $paid) {
            reply(422, ['error' => "This change would leave too few $label points for recorded leave."]);
        }
    }
}
