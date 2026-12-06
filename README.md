# Employee Leave Management

Local PHP/MySQL API and Tailwind admin portal for employee records and administrator-entered leave records.

## Database setup

1. Start MySQL in Laragon.
2. In phpMyAdmin, import `database/schema.sql`. This creates the database and its tables, then inserts the default administrator account.
3. The default login is:

   - Username: `admin`
   - Password: `admin`

   This account is intended for local development. Change the password before exposing the system beyond localhost.

4. Check the MySQL host, database name, username, and password in `api/config.php` if the API cannot connect.

## Run locally

Open a Laragon Terminal in the project folder and start the API:

```powershell
php -S 0.0.0.0:8000 api/index.php
```

Open a second Laragon Terminal in the project folder and serve the frontend:

```powershell
php -S localhost:5500 -t frontend
```

Keep both terminals open, then visit `http://localhost:5500/login.html` and sign in with the default administrator credentials above. Tailwind is loaded from its CDN, so the browser needs internet access.

## Database tables

- `employee_records` stores employee profile and employment information.
- `users` stores login accounts, password hashes, roles, and account status. An account can optionally link to an employee record.
- `employee_leaves` stores leave records entered by administrators.
- `api_tokens` stores API authentication tokens.

`schema.sql` is the single SQL setup file. Import it when creating a new database. It is not a migration for an existing database.

## API routes

Except `POST /login`, routes require `Authorization: Bearer <token>`.

| Method and path | Purpose |
| --- | --- |
| `POST /login` | Sign in with username and password |
| `POST /logout` | Revoke the current token |
| `GET /me` | Return the signed-in user |
| `GET /users` | Admin-only login account list |
| `GET /employees` | Admin-only employee records |
| `POST /employees` | Admin-only create an employee record |
| `GET /leaves` | Admin-only leave records |
| `POST /leaves` | Admin-only record leave for an employee |

The project is configured for local development. Attendance tracking and account creation or password reset workflows are not implemented yet.
