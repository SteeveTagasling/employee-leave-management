<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Authorization, Content-Type');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function reply(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function input(): array
{
    $data = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($data)) reply(400, ['error' => 'Request body must be a JSON object.']);
    return $data;
}

function bearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!$header && function_exists('getallheaders')) {
        $headers = getallheaders();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }
    return preg_match('/^Bearer\s+(.+)$/i', trim($header), $m) ? $m[1] : null;
}

function currentUser(): array
{
    $token = bearerToken();
    if (!$token) reply(401, ['error' => 'Bearer token required.']);
    $stmt = db()->prepare('SELECT u.id, u.username, u.employee_id, e.employee_no, COALESCE(e.full_name, u.display_name, u.username) AS full_name, u.role FROM api_tokens t JOIN users u ON u.id=t.user_id LEFT JOIN employee_records e ON e.id=u.employee_id WHERE t.token_hash=? AND t.expires_at > NOW() AND u.is_active=1');
    $stmt->execute([hash('sha256', $token)]);
    $user = $stmt->fetch();
    if (!$user) reply(401, ['error' => 'Token is invalid or expired.']);
    return $user;
}

function requireAdmin(array $user): void
{
    if ($user['role'] !== 'admin') reply(403, ['error' => 'Administrator access required.']);
}

function employeeLeaveRow(): string
{
    return 'SELECT l.id, l.employee_id, employee.employee_no, employee.full_name, l.leave_type, l.start_date, l.end_date, l.reason, l.created_by, COALESCE(creator_employee.full_name, creator.display_name, creator.username) AS created_by_name, l.created_at FROM employee_leaves l JOIN employee_records employee ON employee.id=l.employee_id JOIN users creator ON creator.id=l.created_by LEFT JOIN employee_records creator_employee ON creator_employee.id=creator.employee_id';
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    $path = trim(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/', '/');
    $segments = explode('/', $path);
    $route = strtolower((string) end($segments));

    if ($route === 'login' && $method === 'POST') {
        $body = input();
        $loginName = trim((string)($body['employee_no'] ?? $body['username'] ?? ''));
        $password = (string)($body['password'] ?? '');
        if ($loginName === '' || $password === '') reply(422, ['error' => 'username or employee number and password are required.']);
        $stmt = db()->prepare('SELECT u.id, u.username, u.employee_id, e.employee_no, COALESCE(e.full_name, u.display_name, u.username) AS full_name, u.role, u.password_hash FROM users u LEFT JOIN employee_records e ON e.id=u.employee_id WHERE (u.username=? OR e.employee_no=?) AND u.is_active=1');
        $stmt->execute([$loginName, $loginName]);
        $user = $stmt->fetch();
        if (!$user || !password_verify($password, $user['password_hash'])) reply(401, ['error' => 'Invalid employee number or password.']);
        $token = bin2hex(random_bytes(32));
        $expires = (new DateTimeImmutable('now'))->modify('+' . TOKEN_LIFETIME_DAYS . ' days')->format('Y-m-d H:i:s');
        db()->prepare('INSERT INTO api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)')->execute([$user['id'], hash('sha256', $token), $expires]);
        unset($user['password_hash']);
        reply(200, ['token' => $token, 'expires_at' => $expires, 'user' => $user]);
    }

    if ($route === 'logout' && $method === 'POST') {
        $user = currentUser();
        db()->prepare('DELETE FROM api_tokens WHERE token_hash=?')->execute([hash('sha256', (string)bearerToken())]);
        reply(200, ['message' => 'Signed out.']);
    }

    $user = currentUser();
    if ($route === 'me' && $method === 'GET') reply(200, ['user' => $user]);

    if ($route === 'users' && $method === 'GET') {
        requireAdmin($user);
        $stmt = db()->query('SELECT u.id, u.username, u.employee_id, e.employee_no, COALESCE(e.full_name, u.display_name, u.username) AS full_name, u.role, u.is_active, u.created_at FROM users u LEFT JOIN employee_records e ON e.id=u.employee_id ORDER BY full_name');
        reply(200, ['users' => $stmt->fetchAll()]);
    }

    if ($route === 'users' && $method === 'POST') {
        requireAdmin($user);

        $body = input();
        $role = strtolower(trim((string)($body['role'] ?? 'employee')));
        $username = trim((string)($body['username'] ?? ''));
        $password = (string)($body['password'] ?? '');

        if (!in_array($role, ['admin', 'employee'], true)
            || strlen($username) < 3 || strlen($username) > 60
            || !preg_match('/^[A-Za-z0-9._-]+$/', $username)
            || strlen($password) < 8 || strlen($password) > 200) {
            reply(422, ['error' => 'Choose an account type, enter a valid username, and use a password with at least 8 characters.']);
        }

        if ($role === 'admin') {
            $displayName = trim((string)($body['display_name'] ?? ''));
            if ($displayName === '' || strlen($displayName) > 150) {
                reply(422, ['error' => 'Enter an administrator name with no more than 150 characters.']);
            }

            try {
                $insert = db()->prepare("INSERT INTO users (employee_id, username, display_name, password_hash, role, is_active) VALUES (NULL, ?, ?, ?, 'admin', 1)");
                $insert->execute([$username, $displayName, password_hash($password, PASSWORD_DEFAULT)]);
            } catch (PDOException $exception) {
                if ($exception->getCode() === '23000') {
                    reply(409, ['error' => 'That username is already in use.']);
                }
                throw $exception;
            }

            $accountId = (int)db()->lastInsertId();
            $accountQuery = db()->prepare('SELECT u.id, u.username, u.employee_id, e.employee_no, COALESCE(e.full_name, u.display_name, u.username) AS full_name, u.role, u.is_active, u.created_at FROM users u LEFT JOIN employee_records e ON e.id=u.employee_id WHERE u.id=?');
            $accountQuery->execute([$accountId]);
            reply(201, ['user' => $accountQuery->fetch()]);
        }

        $employeeId = (int)($body['employee_id'] ?? 0);
        if ($employeeId < 1) {
            reply(422, ['error' => 'Select an employee for this account.']);
        }

        $employeeQuery = db()->prepare("SELECT employee.id, employee.full_name FROM employee_records employee LEFT JOIN users account ON account.employee_id=employee.id WHERE employee.id=? AND employee.employment_status='active' AND account.id IS NULL");
        $employeeQuery->execute([$employeeId]);
        $employee = $employeeQuery->fetch();
        if (!$employee) reply(409, ['error' => 'This employee is inactive, missing, or already has a login account.']);

        try {
            $insert = db()->prepare("INSERT INTO users (employee_id, username, display_name, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'employee', 1)");
            $insert->execute([$employeeId, $username, $employee['full_name'], password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                reply(409, ['error' => 'That username is already in use or the employee already has an account.']);
            }
            throw $exception;
        }

        $accountId = (int)db()->lastInsertId();
        $accountQuery = db()->prepare('SELECT u.id, u.username, u.employee_id, e.employee_no, e.full_name, u.role, u.is_active, u.created_at FROM users u JOIN employee_records e ON e.id=u.employee_id WHERE u.id=?');
        $accountQuery->execute([$accountId]);
        reply(201, ['user' => $accountQuery->fetch()]);
    }

    if ($route === 'users' && $method === 'PATCH') {
        requireAdmin($user);

        $body = input();
        $accountId = (int)($body['id'] ?? 0);
        $username = trim((string)($body['username'] ?? ''));
        $password = (string)($body['password'] ?? '');
        $isActiveInput = (string)($body['is_active'] ?? '');

        if ($accountId < 1 || strlen($username) < 3 || strlen($username) > 60
            || !preg_match('/^[A-Za-z0-9._-]+$/', $username)
            || !in_array($isActiveInput, ['0', '1'], true)
            || ($password !== '' && (strlen($password) < 8 || strlen($password) > 200))) {
            reply(422, ['error' => 'Enter a valid username and status. A new password must be at least 8 characters.']);
        }

        $pdo = db();
        $existingAccount = $pdo->prepare("SELECT id FROM users WHERE id=? AND role='employee'");
        $existingAccount->execute([$accountId]);
        if (!$existingAccount->fetch()) {
            reply(404, ['error' => 'Employee account not found.']);
        }

        try {
            $pdo->beginTransaction();

            if ($password === '') {
                $update = $pdo->prepare("UPDATE users SET username=?, is_active=? WHERE id=? AND role='employee'");
                $update->execute([$username, (int)$isActiveInput, $accountId]);
            } else {
                $update = $pdo->prepare("UPDATE users SET username=?, password_hash=?, is_active=? WHERE id=? AND role='employee'");
                $update->execute([$username, password_hash($password, PASSWORD_DEFAULT), (int)$isActiveInput, $accountId]);
            }

            if ($isActiveInput === '0' || $password !== '') {
                $pdo->prepare('DELETE FROM api_tokens WHERE user_id=?')->execute([$accountId]);
            }

            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($exception instanceof PDOException && $exception->getCode() === '23000') {
                reply(409, ['error' => 'That username is already in use.']);
            }

            throw $exception;
        }

        $accountQuery = $pdo->prepare('SELECT u.id, u.username, u.employee_id, e.employee_no, COALESCE(e.full_name, u.display_name, u.username) AS full_name, u.role, u.is_active, u.created_at FROM users u LEFT JOIN employee_records e ON e.id=u.employee_id WHERE u.id=?');
        $accountQuery->execute([$accountId]);
        reply(200, ['user' => $accountQuery->fetch()]);
    }

    if ($route === 'employees' && $method === 'GET') {
        requireAdmin($user);
        $stmt = db()->query("SELECT e.id, e.employee_no, e.full_name, e.email, e.phone_number, e.department, e.job_title, e.date_hired, e.employment_status, COALESCE(u.role, 'unassigned') AS role, u.is_active AS account_is_active FROM employee_records e LEFT JOIN users u ON u.employee_id=e.id WHERE u.id IS NULL OR u.role='employee' ORDER BY e.full_name");
        reply(200, ['employees' => $stmt->fetchAll()]);
    }

    if ($route === 'employees' && $method === 'POST') {
        requireAdmin($user);

        $body = input();
        $employeeNo = trim((string)($body['employee_no'] ?? ''));
        $fullName = trim((string)($body['full_name'] ?? ''));
        $email = trim((string)($body['email'] ?? ''));
        $phoneNumber = trim((string)($body['phone_number'] ?? ''));
        $department = trim((string)($body['department'] ?? ''));
        $jobTitle = trim((string)($body['job_title'] ?? ''));
        $dateHired = trim((string)($body['date_hired'] ?? ''));
        $employmentStatus = strtolower(trim((string)($body['employment_status'] ?? 'active')));
        $validDate = static fn(string $date): bool => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
            && DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') === $date;

        if ($employeeNo === '' || $fullName === ''
            || strlen($employeeNo) > 40 || strlen($fullName) > 150
            || strlen($email) > 254 || strlen($phoneNumber) > 40
            || strlen($department) > 120 || strlen($jobTitle) > 120
            || ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL))
            || ($dateHired !== '' && !$validDate($dateHired))
            || !in_array($employmentStatus, ['active', 'inactive'], true)) {
            reply(422, ['error' => 'Provide a valid employee number and name. Check the email, date, and status fields.']);
        }

        try {
            $insert = db()->prepare('INSERT INTO employee_records (employee_no, full_name, email, phone_number, department, job_title, date_hired, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $insert->execute([
                $employeeNo,
                $fullName,
                $email !== '' ? $email : null,
                $phoneNumber !== '' ? $phoneNumber : null,
                $department !== '' ? $department : null,
                $jobTitle !== '' ? $jobTitle : null,
                $dateHired !== '' ? $dateHired : null,
                $employmentStatus,
            ]);
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                reply(409, ['error' => 'That employee number already exists.']);
            }
            throw $exception;
        }

        $employeeId = (int)db()->lastInsertId();
        $employeeQuery = db()->prepare("SELECT id, employee_no, full_name, email, phone_number, department, job_title, date_hired, employment_status, 'unassigned' AS role, NULL AS account_is_active FROM employee_records WHERE id=?");
        $employeeQuery->execute([$employeeId]);
        reply(201, ['employee' => $employeeQuery->fetch()]);
    }

    if ($route === 'employees' && $method === 'PATCH') {
        requireAdmin($user);

        $body = input();
        $employeeId = (int)($body['id'] ?? 0);
        $employeeNo = trim((string)($body['employee_no'] ?? ''));
        $fullName = trim((string)($body['full_name'] ?? ''));
        $email = trim((string)($body['email'] ?? ''));
        $phoneNumber = trim((string)($body['phone_number'] ?? ''));
        $department = trim((string)($body['department'] ?? ''));
        $jobTitle = trim((string)($body['job_title'] ?? ''));
        $dateHired = trim((string)($body['date_hired'] ?? ''));
        $employmentStatus = strtolower(trim((string)($body['employment_status'] ?? 'active')));
        $validDate = static fn(string $date): bool => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
            && DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') === $date;

        if ($employeeId < 1 || $employeeNo === '' || $fullName === ''
            || strlen($employeeNo) > 40 || strlen($fullName) > 150
            || strlen($email) > 254 || strlen($phoneNumber) > 40
            || strlen($department) > 120 || strlen($jobTitle) > 120
            || ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL))
            || ($dateHired !== '' && !$validDate($dateHired))
            || !in_array($employmentStatus, ['active', 'inactive'], true)) {
            reply(422, ['error' => 'Provide a valid employee number and name. Check the email, date, and status fields.']);
        }

        try {
            $update = db()->prepare('UPDATE employee_records SET employee_no=?, full_name=?, email=?, phone_number=?, department=?, job_title=?, date_hired=?, employment_status=? WHERE id=?');
            $update->execute([
                $employeeNo,
                $fullName,
                $email !== '' ? $email : null,
                $phoneNumber !== '' ? $phoneNumber : null,
                $department !== '' ? $department : null,
                $jobTitle !== '' ? $jobTitle : null,
                $dateHired !== '' ? $dateHired : null,
                $employmentStatus,
                $employeeId,
            ]);
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                reply(409, ['error' => 'That employee number is already in use.']);
            }
            throw $exception;
        }

        $employeeQuery = db()->prepare("SELECT e.id, e.employee_no, e.full_name, e.email, e.phone_number, e.department, e.job_title, e.date_hired, e.employment_status, COALESCE(u.role, 'unassigned') AS role, u.is_active AS account_is_active FROM employee_records e LEFT JOIN users u ON u.employee_id=e.id WHERE e.id=? AND (u.id IS NULL OR u.role='employee')");
        $employeeQuery->execute([$employeeId]);
        $updatedEmployee = $employeeQuery->fetch();
        if (!$updatedEmployee) {
            reply(404, ['error' => 'Employee record not found.']);
        }
        reply(200, ['employee' => $updatedEmployee]);
    }

    if ($route === 'employee-leave-types' && $method === 'GET') {
        requireAdmin($user);

        $employeeId = (int)($_GET['employee_id'] ?? 0);
        if ($employeeId < 1) {
            reply(422, ['error' => 'Select a valid employee.']);
        }

        $employeeQuery = db()->prepare('SELECT id FROM employee_records WHERE id=?');
        $employeeQuery->execute([$employeeId]);
        if (!$employeeQuery->fetch()) {
            reply(404, ['error' => 'Employee record not found.']);
        }

        $assignmentQuery = db()->prepare('SELECT assignment.leave_type_id, allowed_type.name, assignment.days_allowed FROM employee_leave_types assignment JOIN leave_types allowed_type ON allowed_type.id=assignment.leave_type_id WHERE assignment.employee_id=? AND allowed_type.is_active=1 ORDER BY allowed_type.name');
        $assignmentQuery->execute([$employeeId]);
        $assignments = $assignmentQuery->fetchAll();
        reply(200, [
            'employee_id' => $employeeId,
            'assignments' => $assignments,
            'leave_type_ids' => array_map('intval', array_column($assignments, 'leave_type_id'))
        ]);
    }

    if ($route === 'employee-leave-types' && $method === 'PUT') {
        requireAdmin($user);

        $body = input();
        $employeeId = (int)($body['employee_id'] ?? 0);
        $requestedAssignments = $body['assignments'] ?? null;
        if ($employeeId < 1 || !is_array($requestedAssignments)) {
            reply(422, ['error' => 'Select an employee and provide leave type day amounts.']);
        }

        $daysByLeaveType = [];
        foreach ($requestedAssignments as $requestedAssignment) {
            if (!is_array($requestedAssignment)) {
                reply(422, ['error' => 'The leave type assignment is invalid.']);
            }

            $leaveTypeId = filter_var($requestedAssignment['leave_type_id'] ?? null, FILTER_VALIDATE_INT);
            $daysAllowed = filter_var($requestedAssignment['days_allowed'] ?? null, FILTER_VALIDATE_INT);
            if ($leaveTypeId === false || $leaveTypeId < 1 || $daysAllowed === false || $daysAllowed < 1 || $daysAllowed > 365
                || isset($daysByLeaveType[$leaveTypeId])) {
                reply(422, ['error' => 'Each selected leave type needs between 1 and 365 assigned days.']);
            }
            $daysByLeaveType[(int)$leaveTypeId] = (int)$daysAllowed;
        }
        $leaveTypeIds = array_keys($daysByLeaveType);

        $employeeQuery = db()->prepare('SELECT id FROM employee_records WHERE id=?');
        $employeeQuery->execute([$employeeId]);
        if (!$employeeQuery->fetch()) {
            reply(404, ['error' => 'Employee record not found.']);
        }

        if ($leaveTypeIds !== []) {
            $placeholders = implode(',', array_fill(0, count($leaveTypeIds), '?'));
            $typeQuery = db()->prepare("SELECT id FROM leave_types WHERE is_active=1 AND id IN ($placeholders)");
            $typeQuery->execute($leaveTypeIds);
            if (count($typeQuery->fetchAll(PDO::FETCH_COLUMN)) !== count($leaveTypeIds)) {
                reply(422, ['error' => 'Choose only active leave types.']);
            }
        }

        $pdo = db();
        try {
            $pdo->beginTransaction();
            $pdo->prepare('DELETE FROM employee_leave_types WHERE employee_id=?')->execute([$employeeId]);
            $assignmentInsert = $pdo->prepare('INSERT INTO employee_leave_types (employee_id, leave_type_id, days_allowed) VALUES (?, ?, ?)');
            foreach ($leaveTypeIds as $leaveTypeId) {
                $assignmentInsert->execute([$employeeId, $leaveTypeId, $daysByLeaveType[$leaveTypeId]]);
            }
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }

        $assignments = [];
        foreach ($daysByLeaveType as $leaveTypeId => $daysAllowed) {
            $assignments[] = ['leave_type_id' => $leaveTypeId, 'days_allowed' => $daysAllowed];
        }
        reply(200, ['employee_id' => $employeeId, 'assignments' => $assignments]);
    }

    if ($route === 'leave-types' && $method === 'GET') {
        requireAdmin($user);
        $stmt = db()->query('SELECT id, name, points, is_active, created_at FROM leave_types ORDER BY name');
        reply(200, ['leave_types' => $stmt->fetchAll()]);
    }

    if ($route === 'leave-types' && $method === 'POST') {
        requireAdmin($user);

        $body = input();
        $name = trim((string)($body['name'] ?? ''));
        $pointsInput = trim((string)($body['points'] ?? ''));
        if ($name === '' || strlen($name) > 80) {
            reply(422, ['error' => 'Enter a leave type name up to 80 characters long.']);
        }

        if (!preg_match('/^\d{1,4}(?:\.\d{1,2})?$/D', $pointsInput) || (float)$pointsInput > 9999.99) {
            reply(422, ['error' => 'Enter points from 0 to 9999.99, using up to two decimal places.']);
        }

        $points = number_format((float)$pointsInput, 2, '.', '');

        try {
            $insert = db()->prepare('INSERT INTO leave_types (name, points) VALUES (?, ?)');
            $insert->execute([$name, $points]);
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                reply(409, ['error' => 'That leave type already exists.']);
            }
            throw $exception;
        }

        $leaveTypeId = (int)db()->lastInsertId();
        $typeQuery = db()->prepare('SELECT id, name, points, is_active, created_at FROM leave_types WHERE id=?');
        $typeQuery->execute([$leaveTypeId]);
        reply(201, ['leave_type' => $typeQuery->fetch()]);
    }

    if ($route === 'leave-types' && $method === 'PATCH') {
        requireAdmin($user);

        $body = input();
        $leaveTypeId = (int)($body['id'] ?? 0);
        $name = trim((string)($body['name'] ?? ''));
        $pointsInput = trim((string)($body['points'] ?? ''));
        if ($leaveTypeId < 1 || $name === '' || strlen($name) > 80) {
            reply(422, ['error' => 'Select a valid leave type and enter a name up to 80 characters long.']);
        }

        if (!preg_match('/^\d{1,4}(?:\.\d{1,2})?$/D', $pointsInput) || (float)$pointsInput > 9999.99) {
            reply(422, ['error' => 'Enter points from 0 to 9999.99, using up to two decimal places.']);
        }

        $points = number_format((float)$pointsInput, 2, '.', '');
        $pdo = db();
        $existingType = $pdo->prepare('SELECT name FROM leave_types WHERE id=?');
        $existingType->execute([$leaveTypeId]);
        $currentLeaveType = $existingType->fetch();
        if (!$currentLeaveType) {
            reply(404, ['error' => 'Leave type not found.']);
        }

        try {
            $pdo->beginTransaction();
            $update = $pdo->prepare('UPDATE leave_types SET name=?, points=? WHERE id=?');
            $update->execute([$name, $points, $leaveTypeId]);

            if ($currentLeaveType['name'] !== $name) {
                $updateRecords = $pdo->prepare('UPDATE employee_leaves SET leave_type=? WHERE leave_type=?');
                $updateRecords->execute([$name, $currentLeaveType['name']]);
            }

            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }

            if ($exception instanceof PDOException && $exception->getCode() === '23000') {
                reply(409, ['error' => 'That leave type name already exists.']);
            }

            throw $exception;
        }

        $typeQuery = $pdo->prepare('SELECT id, name, points, is_active, created_at FROM leave_types WHERE id=?');
        $typeQuery->execute([$leaveTypeId]);
        reply(200, ['leave_type' => $typeQuery->fetch()]);
    }

    if ($route === 'leave-types' && $method === 'DELETE') {
        requireAdmin($user);

        $body = input();
        $leaveTypeId = (int)($body['id'] ?? 0);
        if ($leaveTypeId < 1) {
            reply(422, ['error' => 'Select a valid leave type to remove.']);
        }

        $delete = db()->prepare('DELETE FROM leave_types WHERE id=?');
        $delete->execute([$leaveTypeId]);
        if ($delete->rowCount() === 0) {
            reply(404, ['error' => 'Leave type not found.']);
        }

        reply(200, ['message' => 'Leave type removed.']);
    }

    if ($route === 'attendance' && $method === 'GET') {
        requireAdmin($user);

        $attendanceDate = trim((string)($_GET['date'] ?? ''));
        $validDate = static fn(string $date): bool => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
            && DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') === $date;
        if (!$validDate($attendanceDate)) {
            reply(422, ['error' => 'Choose a valid attendance date.']);
        }

        $stmt = db()->prepare("SELECT employee.id AS employee_id, employee.employee_no, employee.full_name, employee.department, employee.job_title, attendance.time_in, attendance.time_out, CASE WHEN leave_on_date.employee_id IS NOT NULL THEN 'on_leave' ELSE COALESCE(attendance.status, '') END AS status, CASE WHEN leave_on_date.employee_id IS NOT NULL THEN 1 ELSE 0 END AS on_leave FROM employee_records employee LEFT JOIN attendance_records attendance ON attendance.employee_id=employee.id AND attendance.attendance_date=? LEFT JOIN (SELECT DISTINCT employee_id FROM employee_leaves WHERE start_date<=? AND end_date>=?) leave_on_date ON leave_on_date.employee_id=employee.id WHERE employee.employment_status='active' ORDER BY employee.full_name");
        $stmt->execute([$attendanceDate, $attendanceDate, $attendanceDate]);
        reply(200, ['attendance_date' => $attendanceDate, 'attendance' => $stmt->fetchAll()]);
    }

    if ($route === 'attendance' && $method === 'PUT') {
        requireAdmin($user);

        $body = input();
        $attendanceDate = trim((string)($body['attendance_date'] ?? ''));
        $records = $body['records'] ?? null;
        $validDate = static fn(string $date): bool => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
            && DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') === $date;
        if (!$validDate($attendanceDate) || !is_array($records) || count($records) > 1000) {
            reply(422, ['error' => 'Provide a valid attendance date and employee records.']);
        }

        $validTime = static fn(?string $time): bool => $time === null
            || (bool)preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/', $time);
        $activeEmployeeQuery = db()->prepare("SELECT id FROM employee_records WHERE id=? AND employment_status='active'");
        $leaveQuery = db()->prepare('SELECT id FROM employee_leaves WHERE employee_id=? AND start_date<=? AND end_date>=? LIMIT 1');
        $normalizedRecords = [];
        $seenEmployeeIds = [];

        foreach ($records as $record) {
            if (!is_array($record)) {
                reply(422, ['error' => 'An attendance record is invalid.']);
            }

            $employeeId = (int)($record['employee_id'] ?? 0);
            $status = strtolower(trim((string)($record['status'] ?? '')));
            $timeIn = trim((string)($record['time_in'] ?? ''));
            $timeOut = trim((string)($record['time_out'] ?? ''));
            $timeIn = $timeIn === '' ? null : $timeIn;
            $timeOut = $timeOut === '' ? null : $timeOut;

            if ($employeeId < 1 || isset($seenEmployeeIds[$employeeId])
                || !in_array($status, ['', 'present', 'late', 'absent'], true)
                || !$validTime($timeIn) || !$validTime($timeOut)) {
                reply(422, ['error' => 'Check the employee, attendance status, and time values.']);
            }
            $seenEmployeeIds[$employeeId] = true;

            if (in_array($status, ['present', 'late'], true) && $timeIn === null) {
                reply(422, ['error' => 'Enter a Time In for employees marked Present or Late.']);
            }
            if ($timeOut !== null && $timeIn === null) {
                reply(422, ['error' => 'Enter a Time In before entering a Time Out.']);
            }
            if ($timeIn !== null && $timeOut !== null && substr($timeOut, 0, 5) < substr($timeIn, 0, 5)) {
                reply(422, ['error' => 'Time Out cannot be earlier than Time In.']);
            }
            if ($status === '' && ($timeIn !== null || $timeOut !== null)) {
                reply(422, ['error' => 'Choose an attendance status when entering times.']);
            }
            if ($status === 'absent') {
                $timeIn = null;
                $timeOut = null;
            }

            $activeEmployeeQuery->execute([$employeeId]);
            if (!$activeEmployeeQuery->fetch()) {
                reply(422, ['error' => 'Attendance can only be recorded for active employees.']);
            }

            $leaveQuery->execute([$employeeId, $attendanceDate, $attendanceDate]);
            if ($leaveQuery->fetch()) {
                if ($status !== '') {
                    reply(409, ['error' => 'This employee has a leave record for the selected date.']);
                }
                continue;
            }

            $normalizedRecords[] = [
                'employee_id' => $employeeId,
                'time_in' => $timeIn,
                'time_out' => $timeOut,
                'status' => $status,
            ];
        }

        $pdo = db();
        try {
            $pdo->beginTransaction();
            $delete = $pdo->prepare('DELETE FROM attendance_records WHERE employee_id=? AND attendance_date=?');
            $save = $pdo->prepare('INSERT INTO attendance_records (employee_id, attendance_date, time_in, time_out, status, recorded_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE time_in=VALUES(time_in), time_out=VALUES(time_out), status=VALUES(status), updated_by=VALUES(updated_by), updated_at=CURRENT_TIMESTAMP');

            foreach ($normalizedRecords as $record) {
                if ($record['status'] === '') {
                    $delete->execute([$record['employee_id'], $attendanceDate]);
                    continue;
                }

                $save->execute([
                    $record['employee_id'],
                    $attendanceDate,
                    $record['time_in'],
                    $record['time_out'],
                    $record['status'],
                    $user['id'],
                    $user['id'],
                ]);
            }

            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }

        reply(200, ['message' => 'Attendance saved.']);
    }

    if ($route === 'leaves' && $method === 'GET') {
        requireAdmin($user);
        $stmt = db()->query(employeeLeaveRow() . ' ORDER BY l.start_date DESC, l.created_at DESC');
        reply(200, ['leaves' => $stmt->fetchAll()]);
    }

    if ($route === 'leaves' && $method === 'POST') {
        requireAdmin($user);

        $body = input();
        $employeeId = (int)($body['employee_id'] ?? 0);
        $leaveType = trim((string)($body['leave_type'] ?? ''));
        $startDate = (string)($body['start_date'] ?? '');
        $endDate = (string)($body['end_date'] ?? '');
        $reason = trim((string)($body['reason'] ?? ''));
        $validDate = static fn(string $date): bool => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
            && DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') === $date;

        if ($employeeId < 1 || $leaveType === '' || strlen($leaveType) > 80
            || !$validDate($startDate) || !$validDate($endDate)
            || $endDate < $startDate || $reason === '') {
            reply(422, ['error' => 'Select an employee and provide a valid leave type, date range, and reason.']);
        }

        $leaveTypeQuery = db()->prepare('SELECT allowed_type.id FROM leave_types allowed_type JOIN employee_leave_types assignment ON assignment.leave_type_id=allowed_type.id WHERE assignment.employee_id=? AND allowed_type.name=? AND allowed_type.is_active=1 AND assignment.days_allowed > 0');
        $leaveTypeQuery->execute([$employeeId, $leaveType]);
        if (!$leaveTypeQuery->fetch()) reply(422, ['error' => 'This leave type is not assigned to the selected employee.']);

        $employeeStmt = db()->prepare("SELECT employee.id FROM employee_records employee LEFT JOIN users account ON account.employee_id=employee.id WHERE employee.id=? AND employee.employment_status='active' AND (account.id IS NULL OR account.role='employee')");
        $employeeStmt->execute([$employeeId]);
        if (!$employeeStmt->fetch()) reply(404, ['error' => 'Active employee record not found.']);

        $insertStmt = db()->prepare('INSERT INTO employee_leaves (employee_id, created_by, leave_type, start_date, end_date, reason) VALUES (?, ?, ?, ?, ?, ?)');
        $insertStmt->execute([$employeeId, $user['id'], $leaveType, $startDate, $endDate, $reason]);

        $leaveId = (int)db()->lastInsertId();
        $leaveStmt = db()->prepare(employeeLeaveRow() . ' WHERE l.id=?');
        $leaveStmt->execute([$leaveId]);
        reply(201, ['leave' => $leaveStmt->fetch()]);
    }

    reply(404, ['error' => 'Endpoint not found.']);
} catch (Throwable $e) {
    error_log((string)$e);
    reply(500, ['error' => 'Server error. Check the PHP error log for details.']);
}
