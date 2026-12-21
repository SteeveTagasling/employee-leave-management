<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit;
require_once __DIR__ . '/../api/leave-import.php';

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->exec('CREATE TABLE leave_card_history (
    employee_id INTEGER, source_row INTEGER, card_year INTEGER, period_label TEXT, particulars TEXT, remarks TEXT,
    vacation_earned NUMERIC, vacation_paid NUMERIC, vacation_unpaid NUMERIC, vacation_balance NUMERIC,
    sick_earned NUMERIC, sick_paid NUMERIC, sick_unpaid NUMERIC, sick_balance NUMERIC,
    vacation_error INTEGER, sick_error INTEGER, PRIMARY KEY (employee_id, source_row)
)');

function expectImport(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

function checkChanges(PDO $db, array $rows, int $added, int $updated, int $balances): void
{
    [$new, $same, , $cells, $changed] = importCardHistory($db, 1, $rows);
    expectImport([$new, $changed, $cells] === [$added, $updated, $balances],
        "Unexpected counts: $new inserted, $changed updated, $cells balances changed.");
    expectImport($same + $new + $changed === count($rows), 'Incorrect unchanged row count.');
    expectImport(importCardHistory($db, 1, $rows) === [0, count($rows), 0, 0, 0], 'Repeat upload changed history.');
}

$base = array_fill_keys(HISTORY_AMOUNTS, null) + [
    'card_year' => 2026, 'particulars' => 'Vacation', 'remarks' => null,
    'vacation_error' => 0, 'sick_error' => 0,
];
$rows = [];
foreach ([10, 11, 12] as $line) {
    $rows[] = ['source_row' => $line, 'period_label' => "May $line", 'vacation_paid' => '1.000',
        'vacation_balance' => (string)(20 - $line), 'sick_balance' => '9.500'] + $base;
}
checkChanges($db, $rows, 3, 0, 0);
importCardHistory($db, 2, $rows);

$rows[1]['vacation_paid'] = '1.250';
$rows[1]['vacation_balance'] = '8.750';
$rows[2]['vacation_balance'] = '7.750';
checkChanges($db, $rows, 0, 2, 2);
$rows[1]['remarks'] = 'Corrected';
checkChanges($db, $rows, 0, 1, 0);
$rows[1]['particulars'] = 'Sick';
$rows[1]['vacation_paid'] = null;
$rows[1]['sick_paid'] = '1.250';
$rows[1]['sick_balance'] = '8.250';
$rows[1]['vacation_balance'] = '10.000';
checkChanges($db, $rows, 0, 1, 2);

foreach ($rows as &$row) $row['source_row']++;
unset($row);
$rows[1]['period_label'] = 'May 13';
array_unshift($rows, ['source_row' => 10, 'period_label' => 'May 9', 'vacation_balance' => '11.000'] + $base);
checkChanges($db, $rows, 1, 1, 0);
$rows[3]['sick_balance'] = '0.000';
checkChanges($db, $rows, 0, 1, 1);
$stored = $db->query('SELECT * FROM leave_card_history WHERE employee_id=1 ORDER BY source_row')->fetchAll();
expectImport(count($stored) === count($rows), 'A correction created an extra record.');
foreach ($rows as $i => $row) {
    expectImport(historyKey($stored[$i], true) === historyKey($row, true), 'Wrong record or amount after editing.');
}
checkChanges($db, array_slice($rows, 1, 1), 0, 0, 0);
expectImport((int)$db->query('SELECT COUNT(*) FROM leave_card_history WHERE employee_id=1')->fetchColumn() === 4,
    'A partial upload removed records.');
$later = ['source_row' => 10, 'period_label' => 'August 2', 'sick_paid' => '1.000'] + $base;
checkChanges($db, [$later], 1, 0, 0);
expectImport($db->query('SELECT period_label FROM leave_card_history WHERE employee_id=1 AND source_row=10')->fetchColumn() === 'May 9',
    'A partial upload reused a row number and overwrote an unrelated period.');
expectImport((float)$db->query('SELECT vacation_paid FROM leave_card_history WHERE employee_id=2 AND source_row=11')->fetchColumn() === 1.0,
    'An edit affected another employee.');
echo "Leave history import checks passed.\n";
