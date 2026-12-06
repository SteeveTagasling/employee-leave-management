<?php
declare(strict_types=1);

// Local development defaults. Keep this file out of public version control if
// you later add real credentials. Change these values to match your MySQL setup.
const DB_HOST = '127.0.0.1';
const DB_NAME = 'employee_leave_management';
const DB_USER = 'root';
const DB_PASS = 'admin';
const TOKEN_LIFETIME_DAYS = 30;

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;
    $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}
