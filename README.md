# Employee Leave Management

Local PHP/MySQL API and Tailwind admin portal for employee records and administrator-entered leave records.

## XAMPP setup

1. Install and open XAMPP Control Panel. Start **Apache** and **MySQL**. Apache is used for phpMyAdmin; the app itself runs in the PHP servers below.
2. Open `http://localhost/phpmyadmin`, choose **Import**, select `database/schema.sql`, then click **Import**. It creates any missing tables, adds the standard leave types, and updates `employee_leaves.leave_type` to allow custom types. Back up an existing database before importing this update.
3. The XAMPP defaults in `api/config.php` are MySQL host `127.0.0.1`, port `3306`, user `root`, and a blank password. If you set a MySQL root password or changed its port, update `DB_PASS` or `DB_PORT` in that file.
4. The default application login for a new database is:

   - Username: `admin`
   - Password: `admin`

   Importing `schema.sql` sets the `admin` account password to `admin`, including on an existing database. This starter account is for local development; change the password before exposing the system beyond localhost.

5. Use XAMPP's PHP executable in the VS Code terminal. If PHP reports `could not find driver`, make sure `pdo_mysql` is enabled in `C:\xampp\php\php.ini` and restart the terminal.

## Run locally

Open the project folder in VS Code. In the first integrated terminal, start the API:

```powershell
& "C:\xampp\php\php.exe" -S 127.0.0.1:8000 api/index.php
```

Open a second integrated terminal and serve the frontend:

```powershell
& "C:\xampp\php\php.exe" -S 127.0.0.1:5500 -t frontend
```

Keep both terminals open, then visit `http://127.0.0.1:5500/login.html` and sign in with the administrator account. Tailwind is loaded from its CDN, so the browser needs internet access.

## Database tables

- `employee_records` stores employee profile and employment information.
- `users` stores login accounts, password hashes, roles, and account status. An account can optionally link to an employee record.
- `employee_leaves` stores leave records entered by administrators.
- `leave_types` stores the leave types managed by administrators.
- `api_tokens` stores API authentication tokens.

`schema.sql` is the only SQL setup file. It can create a new database or update the leave type storage on an existing database without dropping employee or leave records.

## API routes

Except `POST /login`, routes require `Authorization: Bearer <token>`.

| Method and path | Purpose |
| --- | --- |
| `POST /login` | Sign in with username and password |
| `POST /logout` | Revoke the current token |
| `GET /me` | Return the signed-in user |
| `GET /users` | Admin-only login account list |
| `POST /users` | Admin-only creation of an employee login account linked to an employee record |
| `GET /employees` | Admin-only employee records |
| `POST /employees` | Admin-only create an employee record |
| `GET /leave-types` | Admin-only list of active and inactive leave types |
| `POST /leave-types` | Admin-only add a leave type |
| `GET /leaves` | Admin-only leave records |
| `POST /leaves` | Admin-only record leave for an employee |

The project is configured for local development. Attendance tracking and password reset workflows are not implemented yet.
