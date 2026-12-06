let employees = [];
let selectedEmployeeId = null;
let currentPage = 1;
let pageSize = 10;
let sortColumn = 'employee_no';
let sortDirection = 'asc';

const employeeTableBody = document.getElementById('employees-body');
const employeeProfile = document.getElementById('employee-profile');
const employeeCount = document.getElementById('employee-count-label');
const employeeSearch = document.getElementById('employee-search');
const pageSizeSelect = document.getElementById('page-size');
const previousButton = document.getElementById('previous-page');
const nextButton = document.getElementById('next-page');
const addEmployeeButton = document.getElementById('add-employee-button');
const employeeModal = document.getElementById('employee-modal');
const employeeForm = document.getElementById('employee-form');
const employeeFormError = document.getElementById('employee-form-error');
const saveEmployeeButton = document.getElementById('save-employee');

function openEmployeeModal() {
  employeeForm.reset();
  employeeFormError.classList.add('hidden');
  employeeModal.classList.remove('hidden');
  employeeModal.classList.add('flex');
  document.getElementById('employee-no').focus();
}

function closeEmployeeModal() {
  employeeModal.classList.add('hidden');
  employeeModal.classList.remove('flex');
  addEmployeeButton.focus();
}

function displayValue(value) {
  return value ? escapeHTML(value) : '—';
}

function formatHireDate(value) {
  if (!value) {
    return '—';
  }

  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

function employeeIsActive(employee) {
  return employee.employment_status === 'active';
}

function getFilteredEmployees() {
  const searchTerm = employeeSearch.value.trim().toLowerCase();

  return employees
    .filter(employee => {
      const searchableFields = [
        employee.employee_no,
        employee.full_name,
        employee.department,
        employee.job_title,
        employee.phone_number,
        employee.email,
        employee.role,
        employee.employment_status,
        employee.date_hired
      ];

      return searchableFields
        .some(value => String(value || '').toLowerCase().includes(searchTerm));
    })
    .sort((first, second) => {
      const firstValue = String(first[sortColumn] || '');
      const secondValue = String(second[sortColumn] || '');
      const comparison = firstValue.localeCompare(secondValue, undefined, {
        numeric: true,
        sensitivity: 'base'
      });

      return sortDirection === 'asc' ? comparison : -comparison;
    });
}

function employeeInitials(fullName) {
  return String(fullName || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0))
    .join('')
    .toUpperCase();
}

function renderProfile(employee) {
  if (!employee) {
    employeeProfile.innerHTML = `
      <div class="py-10 text-center text-sm text-slate-400">
        No employee selected.
      </div>`;
    return;
  }

  const isActive = employeeIsActive(employee);
  const employmentStatus = isActive ? 'Active' : 'Inactive';
  const employmentStatusClass = statusBadgeClass(isActive ? 'active' : 'inactive');
  const accountStatus = employee.account_is_active === null
    ? 'No login account'
    : Number(employee.account_is_active) === 1 || employee.account_is_active === true
      ? 'Active account'
      : 'Inactive account';

  employeeProfile.innerHTML = `
    <div class="relative -mx-4 -mt-4 flex flex-col items-center overflow-hidden bg-gradient-to-br from-[#102a56] via-blue-900 to-blue-800 px-4 pb-5 pt-6 text-center text-white">
      <div aria-hidden="true" class="absolute -right-8 -top-10 h-36 w-36 rounded-full border-[18px] border-white/5"></div>
      <div class="relative grid h-16 w-16 place-items-center rounded-full border-4 border-white/80 bg-blue-100 text-xl font-semibold text-blue-900 shadow-lg shadow-blue-950/20">
        ${escapeHTML(employeeInitials(employee.full_name))}
      </div>
      <h3 class="mt-3 text-lg font-semibold">${displayValue(employee.full_name)}</h3>
      <p class="mt-1 text-sm text-blue-100">${displayValue(employee.job_title)}</p>
      <span class="${employmentStatusClass} mt-3">${employmentStatus}</span>
    </div>

    <dl class="mt-4 space-y-3">
      <div class="flex items-start justify-between gap-4">
        <dt class="text-sm text-slate-500">Employee number</dt>
        <dd class="text-right text-sm font-medium text-slate-800">${displayValue(employee.employee_no)}</dd>
      </div>
      <div class="flex items-start justify-between gap-4">
        <dt class="text-sm text-slate-500">Department</dt>
        <dd class="text-right text-sm font-medium text-slate-800">${displayValue(employee.department)}</dd>
      </div>
      <div class="flex items-start justify-between gap-4">
        <dt class="text-sm text-slate-500">Position</dt>
        <dd class="text-right text-sm font-medium text-slate-800">${displayValue(employee.job_title)}</dd>
      </div>
      <div class="flex items-start justify-between gap-4">
        <dt class="text-sm text-slate-500">Role</dt>
        <dd class="text-right text-sm font-medium capitalize text-slate-800">${displayValue(employee.role)}</dd>
      </div>
      <div class="flex items-start justify-between gap-4">
        <dt class="text-sm text-slate-500">Date hired</dt>
        <dd class="text-right text-sm font-medium text-slate-800">${formatHireDate(employee.date_hired)}</dd>
      </div>
      <div class="border-t border-blue-100 pt-4">
        <dt class="text-sm text-slate-500">Email</dt>
        <dd class="mt-1 break-all text-sm font-medium text-blue-950">${displayValue(employee.email)}</dd>
      </div>
      <div>
        <dt class="text-sm text-slate-500">Phone</dt>
        <dd class="mt-1 text-sm font-medium text-slate-800">${displayValue(employee.phone_number)}</dd>
      </div>
      <div class="border-t border-blue-100 pt-4">
        <dt class="text-sm text-slate-500">Login account</dt>
        <dd class="mt-1 text-sm font-medium text-slate-800">${accountStatus}</dd>
      </div>
    </dl>`;
}

function renderEmployeeRow(employee) {
  const selected = Number(employee.id) === Number(selectedEmployeeId);
  const active = employeeIsActive(employee);
  const statusText = active ? 'Active' : 'Inactive';
  const statusClasses = statusBadgeClass(active ? 'active' : 'inactive');
  const rowClasses = selected
    ? 'cursor-pointer bg-blue-50 outline-none ring-1 ring-inset ring-blue-200'
    : 'cursor-pointer outline-none transition-colors hover:bg-blue-50/70 focus:bg-blue-50';

  return `
    <tr
      class="${rowClasses}"
      data-employee-id="${Number(employee.id)}"
      tabindex="0"
      role="button"
      aria-label="View profile for ${escapeHTML(employee.full_name)}"
      aria-pressed="${selected}"
    >
      <td class="whitespace-nowrap border-l-4 ${selected ? 'border-blue-700' : 'border-transparent'} px-3 py-2.5 text-slate-500">${displayValue(employee.employee_no)}</td>
      <td class="px-3 py-2.5">
        <span class="block font-medium text-slate-900">${displayValue(employee.full_name)}</span>
        <span class="mt-0.5 block text-[10px] text-slate-500">${displayValue(employee.job_title)}</span>
      </td>
      <td class="px-3 py-2.5">${displayValue(employee.department)}</td>
      <td class="px-3 py-2.5"><span class="${statusClasses}">${statusText}</span></td>
    </tr>`;
}

function renderEmployees() {
  const filteredEmployees = getFilteredEmployees();
  const pageCount = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  currentPage = Math.min(currentPage, pageCount);

  if (!filteredEmployees.some(employee => Number(employee.id) === Number(selectedEmployeeId))) {
    selectedEmployeeId = filteredEmployees.length > 0 ? filteredEmployees[0].id : null;
  }

  const selectedEmployee = employees.find(employee => Number(employee.id) === Number(selectedEmployeeId));
  renderProfile(selectedEmployee);

  const startIndex = (currentPage - 1) * pageSize;
  const pageEmployees = filteredEmployees.slice(startIndex, startIndex + pageSize);

  if (pageEmployees.length === 0) {
    employeeTableBody.innerHTML = `
      <tr>
        <td colspan="4" class="px-4 py-10 text-center text-slate-500">
          No employee records found.
        </td>
      </tr>`;
  } else {
    employeeTableBody.innerHTML = pageEmployees.map(renderEmployeeRow).join('');
  }

  const firstEntry = filteredEmployees.length === 0 ? 0 : startIndex + 1;
  const lastEntry = Math.min(startIndex + pageSize, filteredEmployees.length);
  employeeCount.textContent = `Showing ${firstEntry} to ${lastEntry} of ${filteredEmployees.length} employees`;
  previousButton.disabled = currentPage <= 1;
  nextButton.disabled = currentPage >= pageCount;
  renderSortIndicators();
}

function renderSortIndicators() {
  document.querySelectorAll('[data-sort-indicator]').forEach(indicator => {
    if (indicator.dataset.sortIndicator === sortColumn) {
      indicator.textContent = sortDirection === 'asc' ? '↑' : '↓';
    } else {
      indicator.textContent = '↕';
    }
  });
}

employeeTableBody.addEventListener('click', event => {
  const row = event.target.closest('[data-employee-id]');

  if (!row) {
    return;
  }

  selectedEmployeeId = Number(row.dataset.employeeId);
  renderEmployees();
});

employeeTableBody.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') {
    return;
  }

  const row = event.target.closest('[data-employee-id]');

  if (!row) {
    return;
  }

  event.preventDefault();
  selectedEmployeeId = Number(row.dataset.employeeId);
  renderEmployees();
  employeeTableBody.querySelector(`[data-employee-id="${selectedEmployeeId}"]`)?.focus();
});

employeeSearch.addEventListener('input', () => {
  currentPage = 1;
  renderEmployees();
});

pageSizeSelect.addEventListener('change', () => {
  pageSize = Number(pageSizeSelect.value);
  currentPage = 1;
  renderEmployees();
});

previousButton.addEventListener('click', () => {
  currentPage -= 1;
  renderEmployees();
});

nextButton.addEventListener('click', () => {
  currentPage += 1;
  renderEmployees();
});

document.querySelectorAll('[data-sort]').forEach(button => {
  button.addEventListener('click', () => {
    const selectedColumn = button.dataset.sort;

    if (selectedColumn === sortColumn) {
      sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      sortColumn = selectedColumn;
      sortDirection = 'asc';
    }

    renderEmployees();
  });
});

addEmployeeButton.addEventListener('click', openEmployeeModal);
document.getElementById('close-employee-modal').addEventListener('click', closeEmployeeModal);
document.getElementById('cancel-employee-form').addEventListener('click', closeEmployeeModal);

employeeModal.addEventListener('click', event => {
  if (event.target === employeeModal) {
    closeEmployeeModal();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !employeeModal.classList.contains('hidden')) {
    closeEmployeeModal();
  }
});

employeeForm.addEventListener('submit', async event => {
  event.preventDefault();

  const formData = new FormData(employeeForm);
  const employeeRecord = Object.fromEntries(formData.entries());
  employeeFormError.classList.add('hidden');
  saveEmployeeButton.disabled = true;
  saveEmployeeButton.textContent = 'Saving…';

  try {
    const result = await api('/employees', {
      method: 'POST',
      body: JSON.stringify(employeeRecord)
    });

    const newEmployee = result.employee;
    employees.push(newEmployee);
    selectedEmployeeId = newEmployee.id;
    employeeSearch.value = '';
    currentPage = 1;

    const newEmployeeIndex = getFilteredEmployees()
      .findIndex(employee => Number(employee.id) === Number(newEmployee.id));
    if (newEmployeeIndex >= 0) {
      currentPage = Math.floor(newEmployeeIndex / pageSize) + 1;
    }

    renderEmployees();
    employeeForm.reset();
    employeeModal.classList.add('hidden');
    employeeModal.classList.remove('flex');
    addEmployeeButton.focus();
  } catch (error) {
    employeeFormError.textContent = error.message;
    employeeFormError.classList.remove('hidden');
  } finally {
    saveEmployeeButton.disabled = false;
    saveEmployeeButton.textContent = 'Save employee record';
  }
});

api('/employees')
  .then(data => {
    employees = data.employees || [];
    selectedEmployeeId = employees.length > 0 ? employees[0].id : null;
    renderEmployees();
  })
  .catch(error => {
    employeeTableBody.innerHTML = `
      <tr>
        <td colspan="4" class="px-4 py-10 text-center text-red-600">
          Could not load employee records.
        </td>
      </tr>`;
    employeeProfile.innerHTML = `
      <div class="py-10 text-center text-sm text-slate-400">
        Employee profile is unavailable.
      </div>`;
    employeeCount.textContent = 'Employee records unavailable';
    showPageError(error.message);
  });
