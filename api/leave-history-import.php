<?php
declare(strict_types=1);

const HISTORY_AMOUNTS = [
    'C' => 'vacation_earned', 'D' => 'vacation_paid', 'E' => 'vacation_unpaid', 'F' => 'vacation_balance',
    'G' => 'sick_earned', 'H' => 'sick_paid', 'I' => 'sick_unpaid', 'J' => 'sick_balance',
];

function historyAmount(string $value, string $cell): ?string
{
    if (in_array($value, ['', '-', '–', '—'], true)) return null;
    if (!is_numeric($value) || abs(round((float)$value, 3)) >= 1000000) {
        throw new InvalidArgumentException("Check the numeric amount in $cell and save the workbook again.");
    }
    return number_format((float)$value, 3, '.', '');
}

function employeeCardHistory(DOMDocument $sheet, array $strings, bool $use1904, string $assumed): array
{
    $started = false;
    $year = null;
    $history = [];
    foreach ($sheet->getElementsByTagName('row') as $row) {
        $index = (int)$row->getAttribute('r');
        $cells = $errors = [];
        foreach ($row->getElementsByTagName('c') as $cell) {
            if (!preg_match('/^([A-K])\d+$/D', $cell->getAttribute('r'), $ref)) continue;
            $column = $ref[1];
            $value = cardCellValue($cell, $strings);
            if ($value !== '') $cells[$column] = $value;
            if ($cell->getAttribute('t') === 'e' || ($value === '' && $cell->getElementsByTagName('f')->length)) {
                $errors[$column] = true;
            }
        }
        $period = $cells['A'] ?? '';
        if (preg_match('/^period$/i', $period) && preg_match('/^particulars$/i', $cells['B'] ?? '')) {
            $started = true;
            continue;
        }
        if (!$started || $period === '') continue;
        if (preg_match('/^(prepared by|noted by|total leave|certified correct)\b/i', $period)) break;
        if (count($cells) === 1 && preg_match('/^(19|20)\d{2}$/D', $period)) {
            $year = (int)$period;
            continue;
        }
        $date = null;
        if (is_numeric($period) && (float)$period >= 10000) {
            $date = assumptionDate($period, $use1904);
            if ($date) $period = (new DateTimeImmutable($date))->format('F j, Y');
        }
        if (!$year && !$date) $date = assumptionDate($period, $use1904);
        $entryYear = $year ?? (int)substr($date ?? $assumed, 0, 4);
        if (mb_strlen($period) > 255 || mb_strlen($cells['B'] ?? '') > 255 || strlen($cells['K'] ?? '') > 65535) {
            throw new InvalidArgumentException("Text in row $index is too long for the leave card.");
        }
        $item = [
            'source_row' => $index, 'card_year' => $entryYear, 'period_label' => $period,
            'particulars' => $cells['B'] ?? null, 'remarks' => $cells['K'] ?? null,
            'vacation_error' => (int)isset($errors['F']), 'sick_error' => (int)isset($errors['J']),
        ];
        foreach (HISTORY_AMOUNTS as $col => $field) {
            if (isset($errors[$col]) && $col !== 'F' && $col !== 'J') {
                throw new InvalidArgumentException("Recalculate $col$index in Excel and save the workbook again.");
            }
            $item[$field] = historyAmount($cells[$col] ?? '', "$col$index");
        }
        $history[] = $item;
    }
    return $history;
}

function historyKey(array $row, bool $includeBalances): string
{
    $text = static fn($value) => mb_strtolower(cardText((string)$value), 'UTF-8');
    $key = [(int)$row['card_year'], $text($row['period_label']), $text($row['particulars'])];
    $hasAmounts = false;
    foreach (HISTORY_AMOUNTS as $field) {
        if (!$includeBalances && str_ends_with($field, '_balance')) continue;
        if ($row[$field] !== null) $hasAmounts = true;
        $key[] = $row[$field] === null ? null : (int)round((float)$row[$field] * 1000);
    }
    if ($includeBalances || (!$row['particulars'] && !$hasAmounts)) $key[] = $text($row['remarks']);
    if ($includeBalances) {
        $key[] = (int)$row['vacation_error'];
        $key[] = (int)$row['sick_error'];
    }
    return json_encode($key, JSON_THROW_ON_ERROR);
}

function historyMatches(array $stored, array $incoming): array
{
    $matches = [];
    $sourceRows = array_column($incoming, 'source_row');
    $shorterSheet = count($incoming) < count($stored);
    $keys = [
        static fn($row) => historyKey($row, true),
        static fn($row) => historyKey($row, false),
        static fn($row) => json_encode([(int)$row['card_year'], mb_strtolower($row['period_label']), mb_strtolower($row['particulars'] ?? '')]),
        static fn($row) => $row['card_year'] . ':' . mb_strtolower($row['period_label']),
    ];
    foreach ($keys as $pass => $key) {
        if (!$stored || !$incoming) break;
        $old = $new = [];
        foreach ($stored as $position => $row) $old[$key($row)][] = $position;
        foreach ($incoming as $index => $row) $new[$key($row)][] = $index;
        foreach ($new as $value => $indices) {
            $positions = $old[$value] ?? [];
            if (!$positions) continue;
            if ($pass >= 2 && (count($indices) !== 1 || count($positions) !== 1)) continue;
            foreach ($indices as $i => $index) {
                if (!isset($positions[$i])) break;
                $position = $positions[$i];
                $matches[$index] = $position;
                unset($stored[$position], $incoming[$index]);
            }
        }
    }

    if ($shorterSheet) return $matches;

    $shifts = [];
    foreach ($matches as $index => $position) $shifts[$index] = $position - $sourceRows[$index];
    $previousShift = $nextShift = null;
    $end = -1;
    foreach ($incoming as $index => $item) {
        if ($index > $end) {
            $previousShift = $shifts[$index - 1] ?? null;
            $end = $index;
            while (isset($incoming[$end + 1])) $end++;
            $nextShift = $shifts[$end + 1] ?? null;
        }
        $offset = $previousShift ?? $nextShift ?? 0;
        if ($nextShift !== null && $nextShift !== $offset) $offset = 0;
        $position = $item['source_row'] + $offset;
        if (!isset($stored[$position])) $position = $item['source_row'];
        if (!isset($stored[$position])) continue;
        $old = $stored[$position];
        if ((int)$old['card_year'] !== $item['card_year'] && $old['period_label'] !== $item['period_label']) continue;
        $matches[$index] = $position;
        unset($stored[$position]);
    }
    return $matches;
}

function importCardHistory(PDO $pdo, int $employeeId, array $history): array
{
    if (!$history) return [0, 0, 0, 0, 0];
    $query = $pdo->prepare('SELECT * FROM leave_card_history WHERE employee_id=? ORDER BY source_row');
    $query->execute([$employeeId]);
    $stored = [];
    foreach ($query as $row) $stored[(int)$row['source_row']] = $row;

    $seen = $incoming = [];
    $review = $repeat = 0;
    foreach ($history as $item) {
        $exact = historyKey($item, true);
        if (isset($seen[$exact])) {
            $repeat++;
            continue;
        }
        $seen[$exact] = true;
        $review += $item['vacation_error'] + $item['sick_error'];
        $incoming[] = $item;
    }

    $matches = historyMatches($stored, $incoming);
    $pending = $before = $matched = [];
    foreach ($incoming as $index => $item) {
        if (!isset($matches[$index])) {
            $pending[] = $item;
            continue;
        }
        $position = $matches[$index];
        $matched[$position] = $item;
        if ($pending) $before[$position] = $pending;
        $pending = [];
    }
    $moves = $newRows = [];
    $cursor = 0;
    foreach ($stored as $position => $row) {
        foreach ($before[$position] ?? [] as $item) {
            $cursor = max($cursor + 1, $item['source_row']);
            $newRows[$cursor] = $item;
        }
        $cursor = max($cursor + 1, $position);
        if ($cursor !== $position) $moves[$position] = $cursor;
    }
    foreach ($pending as $item) {
        $cursor = max($cursor + 1, $item['source_row']);
        $newRows[$cursor] = $item;
    }
    if ($moves) {
        $move = $pdo->prepare('UPDATE leave_card_history SET source_row=? WHERE employee_id=? AND source_row=?');
        foreach (array_reverse($moves, true) as $from => $to) $move->execute([$to, $employeeId, $from]);
    }
    $fields = ['card_year', 'period_label', 'particulars', ...array_values(HISTORY_AMOUNTS),
        'remarks', 'vacation_error', 'sick_error'];
    $values = static fn($row) => array_map(static fn($name) => $row[$name], $fields);
    $update = $pdo->prepare('UPDATE leave_card_history SET ' . implode('=?, ', $fields)
        . '=? WHERE employee_id=? AND source_row=?');
    $updated = $balancesUpdated = 0;
    foreach ($matched as $position => $item) {
        $old = $stored[$position];
        foreach (['vacation', 'sick'] as $type) {
            $balance = $type . '_balance';
            $error = $type . '_error';
            if ($item[$error]) $item[$balance] = $old[$balance];
            if ($item[$balance] != $old[$balance] || ($item[$balance] === null) !== ($old[$balance] === null)
                || (int)$old[$error] !== $item[$error]) $balancesUpdated++;
        }
        if (historyKey($old, true) === historyKey($item, true)
            && $old['period_label'] === $item['period_label'] && $old['particulars'] === $item['particulars']
            && $old['remarks'] === $item['remarks']) {
            $repeat++;
            continue;
        }
        $update->execute([...$values($item), $employeeId, $moves[$position] ?? $position]);
        $updated++;
    }
    $insert = $pdo->prepare('INSERT INTO leave_card_history (employee_id,source_row,' . implode(',', $fields)
        . ') VALUES (?,?,' . implode(',', array_fill(0, count($fields), '?')) . ')');
    foreach ($newRows as $position => $item) {
        $insert->execute([$employeeId, $position, ...$values($item)]);
    }
    return [count($newRows), $repeat, $review, $balancesUpdated, $updated];
}
