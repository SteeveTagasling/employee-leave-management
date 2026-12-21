<?php
declare(strict_types=1);
require_once __DIR__ . '/leave-history-import.php';
require_once __DIR__ . '/employee-name.php';

function cardXml(ZipArchive $book, string $path, int &$budget): DOMDocument
{
    $info = $book->statName($path);
    if (!$info || !$info['size'] || $info['size'] > min($budget, 8 * 1024 * 1024)) {
        throw new InvalidArgumentException('A required workbook part is missing or too large.');
    }
    $budget -= $info['size'];
    $xml = $book->getFromName($path, $info['size']);
    $doc = new DOMDocument();
    if (!$xml || str_contains($xml, "\0") || stripos($xml, '<!DOCTYPE') !== false
        || !$doc->loadXML($xml, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_COMPACT)) {
        throw new InvalidArgumentException('Invalid workbook content. Save the file as an Excel workbook (.xlsx) and try again.');
    }
    return $doc;
}

function cardText(string $value): string
{
    return trim(preg_replace('/[\s\p{Z}]+/u', ' ', str_ireplace('_x000D_', ' ', $value)));
}

function assumptionDate(string $value, bool $use1904): ?string
{
    if (preg_match('/^\d{1,7}(?:\.\d+)?$/D', $value)) {
        $serial = (int)$value;
        if (!$use1904 && ($serial === 0 || $serial === 60)) return null;
        $base = $use1904 ? '1904-01-01' : ($serial < 60 ? '1899-12-31' : '1899-12-30');
        $date = (new DateTimeImmutable($base))->modify("+$serial days");
        return (int)$date->format('Y') <= 9999 ? $date->format('Y-m-d') : null;
    }
    $value = preg_replace('/,\s*/', ' ', $value);
    foreach (['Y-m-d', 'F j Y', 'j F Y', 'm/d/Y', 'm-d-Y', 'j-M-Y'] as $format) {
        $date = DateTimeImmutable::createFromFormat('!' . $format, $value);
        if ($date && !DateTimeImmutable::getLastErrors() && (int)$date->format('Y') >= 1000) {
            return $date->format('Y-m-d');
        }
    }
    return null;
}

function cardCellValue(DOMElement $cell, array $strings): string
{
    $value = $cell->getElementsByTagName('v')->item(0)?->textContent ?? '';
    return cardText(match ($cell->getAttribute('t')) {
        's' => $strings[$value] ?? '',
        'inlineStr' => $cell->getElementsByTagName('is')->item(0)?->textContent ?? '',
        'e', 'b' => '',
        default => $value,
    });
}

function employeeCardHeader(DOMDocument $sheet, array $strings, bool $use1904): array
{
    $fields = [];
    $labels = [
        'full_name' => 'name(?: of (?:the )?employee)?|employee name',
        'date_hired' => 'assumed office|date of assumption',
        'department' => 'division\s*\/\s*office|station',
    ];
    foreach ($sheet->getElementsByTagName('row') as $row) {
        if ((int)$row->getAttribute('r') > 15) break;
        $pending = null;
        foreach ($row->getElementsByTagName('c') as $cell) {
            $value = cardCellValue($cell, $strings);
            if ($value === '') continue;
            if (preg_match('/^(period|particulars)$/i', $value)) break 2;
            foreach ($labels as $field => $pattern) {
                if (preg_match("~^(?:$pattern)\\s*(?::\\s*(.*))?$~iu", $value, $match)) {
                    $pending = $field;
                    $value = $match[1] ?? '';
                    break;
                }
            }
            if ($pending && $value !== '') {
                $fields[$pending] = $value;
                $pending = null;
            }
        }
        if (count($fields) === 3) break;
    }
    $name = $fields['full_name'] ?? '';
    $station = $fields['department'] ?? '';
    $date = assumptionDate($fields['date_hired'] ?? '', $use1904);
    if (!$name || !preg_match('/\p{L}/u', $name) || mb_strlen($name) > 150) {
        throw new InvalidArgumentException('Missing or invalid employee name.');
    }
    if (!$date) throw new InvalidArgumentException('Missing or invalid Assumed Office date.');
    if (!$station || mb_strlen($station) > 120) throw new InvalidArgumentException('Missing or invalid Division/Office.');
    return ['full_name' => $name, 'date_hired' => $date, 'department' => $station];
}

function readEmployeeCards(string $path): array
{
    $book = new ZipArchive();
    if ($book->open($path, ZipArchive::RDONLY) !== true) {
        throw new InvalidArgumentException('Choose a valid, unprotected .xlsx leave card workbook.');
    }
    try {
        $budget = 64 * 1024 * 1024;
        $workbook = cardXml($book, 'xl/workbook.xml', $budget);
        $properties = $workbook->getElementsByTagName('workbookPr')->item(0);
        $use1904 = in_array($properties?->getAttribute('date1904'), ['1', 'true'], true);
        $relations = cardXml($book, 'xl/_rels/workbook.xml.rels', $budget);
        $paths = [];
        foreach ($relations->getElementsByTagName('Relationship') as $rel) {
            if ($rel->getAttribute('TargetMode') === 'External') continue;
            if (preg_match('~^(?:/xl/)?(worksheets/[^/\\\\]+\.xml)$~D', $rel->getAttribute('Target'), $match)) {
                $paths[$rel->getAttribute('Id')] = 'xl/' . $match[1];
            }
        }
        $strings = [];
        if ($book->locateName('xl/sharedStrings.xml') !== false) {
            $shared = cardXml($book, 'xl/sharedStrings.xml', $budget);
            foreach ($shared->getElementsByTagName('si') as $item) $strings[] = $item->textContent;
            unset($item, $shared);
        }
        $cards = $skipped = [];
        foreach ($workbook->getElementsByTagName('sheet') as $sheet) {
            $name = $sheet->getAttribute('name');
            $id = $sheet->getAttribute('r:id');
            if (!isset($paths[$id])) continue;
            $doc = cardXml($book, $paths[$id], $budget);
            try {
                $card = employeeCardHeader($doc, $strings, $use1904);
                $card['history'] = employeeCardHistory($doc, $strings, $use1904, $card['date_hired']);
                $cards[$name] = $card;
            } catch (InvalidArgumentException $error) {
                $skipped[] = "$name — " . $error->getMessage();
            }
            unset($doc);
        }
        if (!$cards && !$skipped) throw new InvalidArgumentException('No leave card worksheets found.');
        return [$cards, $skipped];
    } finally {
        $book->close();
    }
}

function cardNameKey(string $name): string
{
    return mb_strtolower(preg_replace('/\s*,\s*/u', ',', cardText($name)), 'UTF-8');
}

function formatCardEmployeeName(string $name): string
{
    if (preg_match('/\p{Ll}/u', $name)) return $name;

    return formatEmployeeName($name);
}

function addCardEmployees(PDO $pdo, array $cards, array $skipped): array
{
    $pdo->beginTransaction();
    try {
        $known = [];
        $sequence = $added = $existing = $namesUpdated = 0;
        $historyAdded = $historyUpdated = $historyExisting = $review = $balancesUpdated = 0;
        $firstId = $firstChanged = null;
        $rows = $pdo->query('SELECT id, employee_no, full_name, date_hired, department FROM employee_records ORDER BY id FOR UPDATE');
        foreach ($rows as $row) {
            $known[cardNameKey($row['full_name'])][$row['id']] = $row;
            if (preg_match('/^LC-(\d+)$/i', $row['employee_no'], $match)) $sequence = max($sequence, (int)$match[1]);
        }
        $insert = $pdo->prepare("INSERT INTO employee_records (employee_no, full_name, date_hired, department, employment_status)
            VALUES (?, ?, ?, ?, 'active')");
        $rename = $pdo->prepare('UPDATE employee_records SET full_name=? WHERE id=?');
        foreach ($cards as $sheet => $card) {
            $key = cardNameKey($card['full_name']);
            if (isset($known[$key])) {
                $matches = array_values(array_filter($known[$key], static fn($row) =>
                    $row['date_hired'] === $card['date_hired'] || (!$row['date_hired']
                    && (!$row['department'] || mb_strtolower(cardText($row['department'])) === mb_strtolower($card['department'])))));
                if (count($matches) !== 1) {
                    $skipped[] = "$sheet — The name and assumption date do not identify one employee. Check Employee Records.";
                    continue;
                }
                $employeeId = (int)$matches[0]['id'];
                $name = formatCardEmployeeName($matches[0]['full_name']);
                if ($name !== $matches[0]['full_name']) {
                    $rename->execute([$name, $employeeId]);
                    $known[$key][$employeeId]['full_name'] = $name;
                    $firstChanged ??= $employeeId;
                    $namesUpdated++;
                }
                $existing++;
            } else {
                $name = formatCardEmployeeName($card['full_name']);
                $insert->execute([sprintf('LC-%03d', ++$sequence), $name, $card['date_hired'], $card['department']]);
                $employeeId = (int)$pdo->lastInsertId();
                $firstId ??= $employeeId;
                $known[$key][$employeeId] = ['id' => $employeeId, 'full_name' => $name,
                    'date_hired' => $card['date_hired'], 'department' => $card['department']];
                $added++;
            }
            [$newRows, $duplicates, $flagged, $balanceChanges, $updated] = importCardHistory($pdo, $employeeId, $card['history']);
            if ($newRows || $updated) $firstChanged ??= $employeeId;
            $historyAdded += $newRows;
            $historyUpdated += $updated;
            $historyExisting += $duplicates;
            $review += $flagged;
            $balancesUpdated += $balanceChanges;
        }
        $pdo->commit();
        return ['added' => $added, 'existing' => $existing, 'skipped' => $skipped, 'first_id' => $firstId ?? $firstChanged,
            'names_updated' => $namesUpdated,
            'history_added' => $historyAdded, 'history_updated' => $historyUpdated, 'history_existing' => $historyExisting,
            'balance_errors' => $review, 'balances_updated' => $balancesUpdated];
    } catch (Throwable $error) {
        $pdo->rollBack();
        throw $error;
    }
}

function importLeaveCards(): never
{
    $file = $_FILES['workbook'] ?? null;
    if (!$file || in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
        reply(422, ['error' => 'No workbook received. Check the PHP upload limit (' . ini_get('upload_max_filesize') . ').']);
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])
        || strtolower(pathinfo($file['name'], PATHINFO_EXTENSION)) !== 'xlsx') {
        reply(422, ['error' => 'Upload a Leave Card Excel workbook (.xlsx).']);
    }
    if (!class_exists(ZipArchive::class) || !class_exists(DOMDocument::class) || !extension_loaded('mbstring')) {
        reply(500, ['error' => 'Enable PHP zip, DOM and mbstring to import Excel workbooks.']);
    }
    try {
        [$cards, $skipped] = readEmployeeCards($file['tmp_name']);
    } catch (InvalidArgumentException $error) {
        reply(422, ['error' => $error->getMessage()]);
    }
    reply(200, addCardEmployees(db(), $cards, $skipped));
}
