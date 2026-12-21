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

## Import employees and leave history from Excel

On **Employee Records** or **Leave Records**, choose **Import Leave Card** and select a saved `.xlsx` file. Selecting the file starts the import immediately. Each worksheet should have one employee's name, Assumed Office date and Division/Office above the leave entries. These become **Employee Name**, **Date of Assumption** and **Station**.

New active employees receive the next available number in the `LC-001` series. For existing employees the importer matches names without regard to capitalization or extra spaces and checks the assumption date. It converts all-capital names such as **JUAN A. DELA CRUZ III** to **Juan A. Dela Cruz III** for new and matched employees. Names already in mixed case and other profile fields stay unchanged. Check **Review skipped worksheets** for ambiguous names, conflicting dates or invalid fields.

Both new and existing employees receive read-only history from the **Period** and **Particulars** section, including vacation and sick leave amounts, running balances and remarks. To correct an imported record, edit the original worksheet, let Excel recalculate, save the workbook and choose **Import Leave Card** again. The app updates matched records and their saved running balances, including later rows affected by recalculation. Missing or invalid formula results in balance cells appear as **Review**.

The summary shows how many records were added, updated or unchanged. The importer matches saved transactions for each employee first, then checks the year, period and particulars for edits. The template has no permanent transaction ID. Use the full worksheet and keep edited rows in place when changing a period or correcting multiple entries for the same date. A shorter sheet uses content matches only. Omitting rows never deletes history.

Keep manual card entries separate from Excel history because the app applies them after the last imported balance. Leave type assignments and accounts stay unchanged.

PHP needs ZIP, DOM and mbstring enabled. The workbook must fit the PHP upload and POST limits.

## Employee leave cards

Open **Leave Records** and select an employee by name. Search or use **Previous** and **Next** to browse employees. The card uses the employee's hire date for Assumed Office and station for Division / Office.

- **Add card entry** defaults to **Earned Points** and fills both vacation and sick leave with 1.250 earned days each. You can adjust these amounts before saving. Choosing an assigned leave type clears the earned fields.
- The card checks each type's remaining weekdays for each calendar year. The available vacation and sick balances must each cover the assigned points for that category or the entered **With pay** amount, whichever is higher. Types without a point deduction still need available days. Editing an entry replaces its original usage.
- In **Show Leave Types**, set **Points** per weekday and **Deduct from** for each type. In **Add card entry**, choose the start and end dates. Both dates count, excluding Saturdays and Sundays. Leave the end date blank for one day.
- Select a leave type in **Particulars**. For a split, click **+ Add leave type** and set the days for each type except the last, which receives the remaining weekdays. Each type needs at least one whole weekday. For example, a 30-weekday entry can include 23 days of vacation and 7 days of sick leave.
- The card multiplies each type's weekdays by its point rate to suggest **With pay** amounts. You can edit **With pay** and **Without pay**. Only **Earned** is locked for leave types. The saved **With pay** amounts determine the deductions. Changing the leave types or weekday counts recalculates the suggestions.
- Use **Jump to year** to browse long cards. Imported Excel history is read-only, in worksheet order. The app preserves period labels, notes and recorded running balances. A **Review** cell indicates an Excel formula error. An unresolved closing balance prevents the app from showing a combined balance.
- New entries follow any imported history. Each balance starts at the last recorded balance, adds earned credits and subtracts paid leave points. Unpaid time is shown separately.
- **Remaining leave days** at the bottom lists each active type assigned to the employee. Choose a year to see the current allowance less weekdays recorded in that calendar year. Split entries use the order shown in Particulars across year boundaries. Each entry counts once, including overlapping entries. Point adjustments, Earned Points and unclassified Excel history do not affect these day counts.
- The **Particulars** dropdown shows the remaining days for each type and disables exhausted types. It uses the selected allowance year until you enter dates, then uses the first weekday of each split. While editing, the original entry's days are available for reassignment.
- To delete a record as an administrator, click its **Particulars**, choose **Delete record**, and confirm. This removes the whole entry, including all splits and any linked absence, and recalculates points and annual allowances. Earned credits needed for recorded leave cannot be deleted. Imported Excel rows remain read-only.
- **Print card** prints the selected employee's card with signature lines.

For an existing installation, import `database/schema.sql` to add card storage and the `deduct_from` setting. On first upgrade, Annual and Vacation use the vacation balance and Sick uses the sick balance. Other leave types default to no automatic deduction. Imported records are kept in the local database.

## Database tables

- `employee_records` stores employee profile and employment information.
- `users` stores login accounts, password hashes, roles, and account status. An account can optionally link to an employee record.
- `employee_leaves` stores leave records entered by administrators.
- `leave_card_entries` stores credits and absences in thousandths of a day, optionally linked to a recorded leave.
- `leave_card_history` keeps historical worksheet rows by employee and source row. These entries do not create calendar events.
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
| `POST /import-leave-cards` | Admin-only employee and leave history import from a multipart `workbook` file (.xlsx) |
| `GET /leave-types` | Admin-only list of active and inactive leave types |
| `POST /leave-types` | Admin-only add a leave type |
| `GET /leaves` | Admin-only leave records, optionally filtered by `employee_id` |
| `GET /leave-card?employee_id=…` | Admin-only card entries for one employee |
| `POST /leave-card` | Admin-only creation of a card entry, optionally linked by `leave_id` |
| `PATCH /leave-card` | Admin-only update of a card entry by `employee_id` and `id` |
| `POST /leaves` | Admin-only record leave for an employee |

The project is configured for local development. Password reset workflows are not implemented yet.
