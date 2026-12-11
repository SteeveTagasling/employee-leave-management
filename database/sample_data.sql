USE employee_leave_management;

INSERT IGNORE INTO employee_records (
  employee_no,
  full_name,
  email,
  phone_number,
  department,
  job_title,
  date_hired,
  employment_status
)
VALUES
  ('EMP-SAMPLE-001', 'Alex Santos', 'alex.santos@example.com', '09170000001', 'Human Resources', 'Administrative Officer', '2020-01-15', 'active'),
  ('EMP-SAMPLE-002', 'Maria Reyes', 'maria.reyes@example.com', '09170000002', 'Finance', 'Accountant', '2021-03-10', 'active'),
  ('EMP-SAMPLE-003', 'Daniel Cruz', 'daniel.cruz@example.com', '09170000003', 'Legal Services', 'Legal Assistant', '2019-08-05', 'active'),
  ('EMP-SAMPLE-004', 'Sofia Garcia', 'sofia.garcia@example.com', '09170000004', 'Records Management', 'Records Officer', '2022-02-21', 'active'),
  ('EMP-SAMPLE-005', 'Miguel Torres', 'miguel.torres@example.com', '09170000005', 'Information Technology', 'Systems Analyst', '2018-11-12', 'active'),
  ('EMP-SAMPLE-006', 'Amara Villanueva', 'amara.villanueva@example.com', '09170000006', 'Human Resources', 'Training Officer', '2021-09-27', 'active'),
  ('EMP-SAMPLE-007', 'Gabriel Mendoza', 'gabriel.mendoza@example.com', '09170000007', 'Administration', 'Administrative Aide', '2020-06-18', 'active'),
  ('EMP-SAMPLE-008', 'Isabella Flores', 'isabella.flores@example.com', '09170000008', 'Information Technology', 'Systems Analyst', '2023-01-09', 'active'),
  ('EMP-SAMPLE-009', 'Rafael Bautista', 'rafael.bautista@example.com', '09170000009', 'Finance', 'Budget Officer', '2017-04-03', 'active');

INSERT IGNORE INTO users (
  employee_id,
  username,
  display_name,
  password_hash,
  role,
  is_active
)
SELECT
  NULL,
  'admin',
  'System Administrator',
  '$2y$10$gjgp9EhSUq8aTprV3DzpOunILbfevm.l3xq2wG6C2d45YJOy.ZVqK',
  'admin',
  TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM users
  WHERE username = 'admin'
)
UNION ALL
SELECT
  employee.id,
  sample_accounts.username,
  employee.full_name,
  '$2y$10$gjgp9EhSUq8aTprV3DzpOunILbfevm.l3xq2wG6C2d45YJOy.ZVqK',
  'employee',
  TRUE
FROM employee_records AS employee
JOIN (
  SELECT 'EMP-SAMPLE-001' AS employee_no, 'employee01' AS username
  UNION ALL SELECT 'EMP-SAMPLE-002', 'employee02'
  UNION ALL SELECT 'EMP-SAMPLE-003', 'employee03'
  UNION ALL SELECT 'EMP-SAMPLE-004', 'employee04'
  UNION ALL SELECT 'EMP-SAMPLE-005', 'employee05'
  UNION ALL SELECT 'EMP-SAMPLE-006', 'employee06'
  UNION ALL SELECT 'EMP-SAMPLE-007', 'employee07'
  UNION ALL SELECT 'EMP-SAMPLE-008', 'employee08'
  UNION ALL SELECT 'EMP-SAMPLE-009', 'employee09'
) AS sample_accounts ON sample_accounts.employee_no = employee.employee_no
  AND NOT EXISTS (
    SELECT 1
    FROM users
    WHERE username = sample_accounts.username
  );

INSERT IGNORE INTO leave_types (name, points, is_active)
VALUES
  ('Annual', 1.00, TRUE),
  ('Sick', 1.00, TRUE),
  ('Emergency', 1.00, TRUE);
