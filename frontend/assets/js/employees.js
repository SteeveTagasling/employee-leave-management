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
const fullNameInput = document.getElementById('full-name');
const employeeFormError = document.getElementById('employee-form-error');
const saveEmployeeButton = document.getElementById('save-employee');
const assignLeaveModal = document.getElementById('assign-leave-modal');
const assignLeaveForm = document.getElementById('assign-leave-form');
const assignLeaveOptions = document.getElementById('assign-leave-options');
const assignLeaveError = document.getElementById('assign-leave-error');
const assignLeaveSuccess = document.getElementById('assign-leave-success');
const saveAssignLeaveButton = document.getElementById('save-assign-leave');
let assigningEmployeeId = null;
let assignLeaveTrigger = null;
let assignLeaveRequestId = 0;
let editingEmployeeId = null;
const employeeLeaveAssignments = new Map();

function openEmployeeModal(employee = null) {
  employeeForm.reset();
  employeeFormError.classList.add('hidden');
  editingEmployeeId = employee ? Number(employee.id) : null;
  const isEditing = editingEmployeeId !== null;
  document.getElementById('employee-modal-title').textContent = isEditing
    ? 'Update Employee Record'
    : 'Add Employee Record';
  document.getElementById('employee-modal-description').textContent = isEditing
    ? 'Update this employee’s personnel and employment details.'
    : 'Enter the employee’s personnel and employment details.';
  saveEmployeeButton.textContent = isEditing ? 'Update employee record' : 'Save employee record';

  if (employee) {
    document.getElementById('employee-no').value = employee.employee_no || '';
    fullNameInput.value = employee.full_name || '';
    document.getElementById('department').value = employee.department || '';
    document.getElementById('job-title').value = employee.job_title || '';
    document.getElementById('email').value = employee.email || '';
    document.getElementById('phone-number').value = employee.phone_number || '';
    document.getElementById('date-hired').value = employee.date_hired || '';
    document.getElementById('employment-status').value = employee.employment_status || 'active';
  }

  employeeModal.classList.remove('hidden');
  employeeModal.classList.add('flex');
  document.getElementById('employee-no').focus();
}

function closeEmployeeModal() {
  employeeModal.classList.add('hidden');
  employeeModal.classList.remove('flex');
  editingEmployeeId = null;
  addEmployeeButton.focus();
}

async function openAssignLeaveModal(employee, trigger) {
  assigningEmployeeId = Number(employee.id);
  const requestId = ++assignLeaveRequestId;
  assignLeaveTrigger = trigger;
  assignLeaveError.classList.add('hidden');
  assignLeaveSuccess.classList.add('hidden');
  assignLeaveOptions.innerHTML = '<p class="py-6 text-center text-sm text-slate-400">Loading leave types…</p>';
  saveAssignLeaveButton.disabled = true;
  document.getElementById('assign-leave-employee-name').textContent = `${employee.full_name} (${employee.employee_no})`;
  assignLeaveModal.classList.remove('hidden');
  assignLeaveModal.classList.add('flex');
  document.getElementById('close-assign-leave-modal').focus();

  try {
    const [typeData, assignmentData] = await Promise.all([
      api('/leave-types'),
      api(`/employee-leave-types?employee_id=${assigningEmployeeId}`)
    ]);
    if (requestId !== assignLeaveRequestId || assigningEmployeeId !== Number(employee.id)) return;

    const activeTypes = (typeData.leave_types || []).filter(type => (
      Number(type.is_active) === 1 || type.is_active === true
    ));
    const assignmentByType = new Map((assignmentData.assignments || []).map(assignment => (
      [Number(assignment.leave_type_id), Number(assignment.days_allowed)]
    )));

    if (activeTypes.length === 0) {
      assignLeaveOptions.innerHTML = '<p class="py-6 text-center text-sm text-slate-400">No active leave types are available.</p>';
    } else {
      assignLeaveOptions.innerHTML = activeTypes.map(type => {
        const typeId = Number(type.id);
        const assignedDays = assignmentByType.get(typeId) || 0;
        const isAssigned = assignmentByType.has(typeId);
        const daysValue = assignedDays > 0 ? assignedDays : '';

        return `
          <div class="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 border border-slate-200 px-3 py-2.5 transition hover:bg-blue-50">
            <label for="assign-leave-type-${typeId}" class="flex cursor-pointer items-center gap-3 text-sm">
              <input id="assign-leave-type-${typeId}" type="checkbox" data-leave-type-checkbox value="${typeId}" ${isAssigned ? 'checked' : ''} class="h-4 w-4 accent-[#102a56]">
              <span class="font-medium text-slate-800">${escapeHTML(type.name)}</span>
            </label>
            <label for="assign-leave-days-${typeId}" class="text-xs font-medium text-slate-600">
              Days allowed
              <input id="assign-leave-days-${typeId}" type="number" min="1" max="365" step="1" value="${daysValue}" ${isAssigned ? 'required' : 'disabled'} class="mt-1 w-full border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100" placeholder="Days">
            </label>
          </div>`;
      }).join('');

      assignLeaveOptions.querySelectorAll('[data-leave-type-checkbox]').forEach(checkbox => {
        const daysInput = document.getElementById(`assign-leave-days-${checkbox.value}`);
        checkbox.addEventListener('change', () => {
          daysInput.disabled = !checkbox.checked;
          daysInput.required = checkbox.checked;
          if (!checkbox.checked) daysInput.value = '';
        });
      });
    }

    saveAssignLeaveButton.disabled = false;
  } catch (error) {
    if (requestId !== assignLeaveRequestId) return;
    assignLeaveOptions.innerHTML = '';
    assignLeaveError.textContent = error.message;
    assignLeaveError.classList.remove('hidden');
  }
}

function closeAssignLeaveModal() {
  assignLeaveRequestId += 1;
  assignLeaveModal.classList.add('hidden');
  assignLeaveModal.classList.remove('flex');
  assignLeaveForm.reset();
  assigningEmployeeId = null;
  assignLeaveTrigger?.focus();
}

function displayValue(value) {
  return value ? escapeHTML(value) : '—';
}

function renderAssignedLeave(employeeId) {
  const assignmentState = employeeLeaveAssignments.get(Number(employeeId));
  if (!assignmentState || assignmentState.status === 'loading') {
    return '<p class="text-sm text-slate-400">Loading assigned leave…</p>';
  }

  if (assignmentState.status === 'error') {
    return '<p class="text-sm text-red-600">Could not load assigned leave types.</p>';
  }

  if (assignmentState.assignments.length === 0) {
    return '<p class="text-sm text-slate-400">No leave types assigned.</p>';
  }

  return `
    <ul class="space-y-2">
      ${assignmentState.assignments.map(assignment => `
        <li class="flex items-center justify-between gap-3 text-sm">
          <span class="font-medium text-slate-800">${escapeHTML(assignment.name)}</span>
          <span class="whitespace-nowrap text-slate-500">${Number(assignment.days_allowed)} days</span>
        </li>`).join('')}
    </ul>`;
}

async function loadEmployeeAssignedLeave(employeeId) {
  const id = Number(employeeId);
  if (!id || employeeLeaveAssignments.has(id)) return;

  employeeLeaveAssignments.set(id, { status: 'loading', assignments: [] });

  try {
    const result = await api(`/employee-leave-types?employee_id=${id}`);
    employeeLeaveAssignments.set(id, {
      status: 'loaded',
      assignments: result.assignments || []
    });
  } catch {
    employeeLeaveAssignments.set(id, { status: 'error', assignments: [] });
  }

  if (Number(selectedEmployeeId) === id) {
    const employee = employees.find(item => Number(item.id) === id);
    renderProfile(employee);
  }
}

function formatAssumptionDate(value) {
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
        <dt class="text-sm text-slate-500">Station</dt>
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
        <dt class="text-sm text-slate-500">Date of Assumption</dt>
        <dd class="text-right text-sm font-medium text-slate-800">${formatAssumptionDate(employee.date_hired)}</dd>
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
        <dt class="mb-2 text-sm text-slate-500">Assigned Leave</dt>
        <dd>${renderAssignedLeave(employee.id)}</dd>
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
      </td>
      <td class="px-3 py-2.5">${displayValue(employee.job_title)}</td>
      <td class="px-3 py-2.5">${displayValue(employee.department)}</td>
      <td class="px-3 py-2.5"><span class="${statusClasses}">${statusText}</span></td>
      <td class="px-3 py-2.5">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            data-update-employee="${Number(employee.id)}"
            class="inline-flex items-center gap-1.5 whitespace-nowrap bg-yellow-400 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 transition hover:bg-yellow-500"
          >
            <svg aria-hidden="true" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="none">
              <path d="M13.5 3.5a2.12 2.12 0 0 1 3 3L7 16l-4 1 1-4 9.5-9.5Z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" />
              <path d="m12 5 3 3" stroke="currentColor" stroke-linecap="round" stroke-width="1.5" />
            </svg>
            <span>Update</span>
          </button>
          <button
            type="button"
            data-assign-leave="${Number(employee.id)}"
            class="inline-flex items-center gap-1.5 whitespace-nowrap bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
          >
            <svg aria-hidden="true" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="none">
              <rect x="3.5" y="4.5" width="13" height="12" rx="1.5" stroke="currentColor" stroke-width="1.5" />
              <path d="M6.5 2.75v3.5M13.5 2.75v3.5M3.5 8h13M10 10.5v4M8 12.5h4" stroke="currentColor" stroke-linecap="round" stroke-width="1.5" />
            </svg>
            <span>Assign Leave</span>
          </button>
        </div>
      </td>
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
  if (selectedEmployee) loadEmployeeAssignedLeave(selectedEmployee.id);

  const startIndex = (currentPage - 1) * pageSize;
  const pageEmployees = filteredEmployees.slice(startIndex, startIndex + pageSize);

  if (pageEmployees.length === 0) {
    employeeTableBody.innerHTML = `
      <tr>
        <td colspan="6" class="px-4 py-10 text-center text-slate-500">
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
  const updateButton = event.target.closest('[data-update-employee]');
  if (updateButton) {
    const employee = employees.find(item => Number(item.id) === Number(updateButton.dataset.updateEmployee));
    if (employee) openEmployeeModal(employee);
    return;
  }

  const assignButton = event.target.closest('[data-assign-leave]');
  if (assignButton) {
    const employee = employees.find(item => Number(item.id) === Number(assignButton.dataset.assignLeave));
    if (employee) openAssignLeaveModal(employee, assignButton);
    return;
  }

  const row = event.target.closest('[data-employee-id]');

  if (!row) {
    return;
  }

  selectedEmployeeId = Number(row.dataset.employeeId);
  renderEmployees();
});

employeeTableBody.addEventListener('keydown', event => {
  if (event.target.closest('[data-assign-leave], [data-update-employee]')) {
    return;
  }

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

addEmployeeButton.addEventListener('click', () => openEmployeeModal());
document.getElementById('close-assign-leave-modal').addEventListener('click', closeAssignLeaveModal);
document.getElementById('cancel-assign-leave').addEventListener('click', closeAssignLeaveModal);

assignLeaveModal.addEventListener('click', event => {
  if (event.target === assignLeaveModal) {
    closeAssignLeaveModal();
  }
});

assignLeaveForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!assigningEmployeeId) return;

  const selectedAssignments = [...assignLeaveForm.querySelectorAll('[data-leave-type-checkbox]:checked')]
    .map(checkbox => ({
      leave_type_id: Number(checkbox.value),
      days_allowed: Number(document.getElementById(`assign-leave-days-${checkbox.value}`).value)
    }));
  assignLeaveError.classList.add('hidden');
  assignLeaveSuccess.classList.add('hidden');
  saveAssignLeaveButton.disabled = true;
  saveAssignLeaveButton.textContent = 'Saving…';

  try {
    await api('/employee-leave-types', {
      method: 'PUT',
      body: JSON.stringify({
        employee_id: assigningEmployeeId,
        assignments: selectedAssignments
      })
    });

    assignLeaveSuccess.textContent = 'Eligible leave types and day amounts saved for this employee.';
    assignLeaveSuccess.classList.remove('hidden');
    employeeLeaveAssignments.delete(assigningEmployeeId);
    await loadEmployeeAssignedLeave(assigningEmployeeId);
  } catch (error) {
    assignLeaveError.textContent = error.message;
    assignLeaveError.classList.remove('hidden');
  } finally {
    saveAssignLeaveButton.disabled = false;
    saveAssignLeaveButton.textContent = 'Save assignments';
  }
});

document.getElementById('close-employee-modal').addEventListener('click', closeEmployeeModal);
document.getElementById('cancel-employee-form').addEventListener('click', closeEmployeeModal);

employeeModal.addEventListener('click', event => {
  if (event.target === employeeModal) {
    closeEmployeeModal();
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!assignLeaveModal.classList.contains('hidden')) closeAssignLeaveModal();
  else if (!employeeModal.classList.contains('hidden')) closeEmployeeModal();
});

function formatFullNameInput() {
  fullNameInput.value = fullNameInput.value.trim().replace(/\s+/gu, ' ')
    .replace(/[\p{L}\p{M}]+/gu, word => {
      const upper = word.toUpperCase();
      if (['II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX'].includes(upper)) return upper;
      if (/^\p{Lu}\p{Ll}+(?:\p{Lu}\p{Ll}+)+$/u.test(word)) return word;
      return word.toLowerCase().replace(/^\p{L}/u, first => first.toUpperCase());
    });
}

fullNameInput.addEventListener('blur', formatFullNameInput);
employeeForm.addEventListener('submit', async event => {
  event.preventDefault();
  formatFullNameInput();

  const formData = new FormData(employeeForm);
  const employeeRecord = Object.fromEntries(formData.entries());
  const isEditing = editingEmployeeId !== null;
  if (isEditing) employeeRecord.id = editingEmployeeId;
  employeeFormError.classList.add('hidden');
  saveEmployeeButton.disabled = true;
  saveEmployeeButton.textContent = 'Saving…';

  try {
    const result = await api('/employees', {
      method: isEditing ? 'PATCH' : 'POST',
      body: JSON.stringify(employeeRecord)
    });

    const updatedEmployee = result.employee;
    if (isEditing) {
      employees = employees.map(employee => (
        Number(employee.id) === Number(updatedEmployee.id) ? updatedEmployee : employee
      ));
      selectedEmployeeId = updatedEmployee.id;
    } else {
      employees.push(updatedEmployee);
      selectedEmployeeId = updatedEmployee.id;
      employeeSearch.value = '';
      currentPage = 1;

      const newEmployeeIndex = getFilteredEmployees()
        .findIndex(employee => Number(employee.id) === Number(updatedEmployee.id));
      if (newEmployeeIndex >= 0) {
        currentPage = Math.floor(newEmployeeIndex / pageSize) + 1;
      }
    }

    renderEmployees();
    employeeForm.reset();
    closeEmployeeModal();
  } catch (error) {
    employeeFormError.textContent = error.message;
    employeeFormError.classList.remove('hidden');
  } finally {
    saveEmployeeButton.disabled = false;
    saveEmployeeButton.textContent = editingEmployeeId === null
      ? 'Save employee record'
      : 'Update employee record';
  }
});

async function loadEmployeePage(firstId) {
  try {
    const data = await api('/employees');
    employees = data.employees || [];
    selectedEmployeeId = firstId ?? employees[0]?.id ?? null;
    if (firstId) {
      employeeSearch.value = '';
      const index = getFilteredEmployees().findIndex(employee => Number(employee.id) === Number(firstId));
      currentPage = Math.floor(Math.max(0, index) / pageSize) + 1;
    }
    renderEmployees();
  } catch (error) {
    employeeTableBody.innerHTML = `
      <tr>
        <td colspan="6" class="px-4 py-10 text-center text-red-600">
          Could not load employee records.
        </td>
      </tr>`;
    employeeProfile.innerHTML = `
      <div class="py-10 text-center text-sm text-slate-400">
        Employee profile is unavailable.
      </div>`;
    employeeCount.textContent = 'Employee records unavailable';
    showPageError(error.message);
  }
}

setupLeaveImport(loadEmployeePage);
loadEmployeePage();
