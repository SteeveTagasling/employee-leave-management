const leaveForm = document.getElementById('leave-form');
const employeeSelect = document.getElementById('employee-id');
const leavesBody = document.getElementById('leaves-body');
const leaveSearch = document.getElementById('leave-search');
const successMessage = document.getElementById('page-success');
let employees = [];
let leaves = [];

function formatLeaveDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatLeaveType(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, character => character.toUpperCase());
}

function renderEmployeeOptions() {
  const activeEmployees = employees.filter(employee => employee.employment_status === 'active');

  if (activeEmployees.length === 0) {
    employeeSelect.innerHTML = '<option value="">No active employees found</option>';
    return;
  }

  employeeSelect.innerHTML = `
    <option value="">Choose an employee</option>
    ${activeEmployees.map(employee => `
      <option value="${Number(employee.id)}">
        ${escapeHTML(employee.full_name)} (${escapeHTML(employee.employee_no)})
      </option>`).join('')}`;
}

function renderLeaveRows(query = '') {
  const searchTerm = query.trim().toLowerCase();
  const visibleLeaves = leaves.filter(leave => (
    `${leave.full_name} ${leave.employee_no} ${leave.leave_type}`
      .toLowerCase()
      .includes(searchTerm)
  ));

  if (visibleLeaves.length === 0) {
    leavesBody.innerHTML = `
      <tr>
        <td colspan="5" class="py-10 text-center text-slate-400">
          No leave records found.
        </td>
      </tr>`;
    return;
  }

  leavesBody.innerHTML = visibleLeaves.map(leave => `
    <tr>
      <td>
        <span class="font-medium">${escapeHTML(leave.full_name)}</span><br>
        <span class="text-xs text-slate-400">${escapeHTML(leave.employee_no)}</span>
      </td>
      <td>${escapeHTML(formatLeaveType(leave.leave_type))}</td>
      <td class="whitespace-nowrap">
        ${formatLeaveDate(leave.start_date)}<br>
        <span class="text-xs text-slate-400">to ${formatLeaveDate(leave.end_date)}</span>
      </td>
      <td class="max-w-xs">${escapeHTML(leave.reason)}</td>
      <td>${escapeHTML(leave.created_by_name)}</td>
    </tr>`).join('');
}

async function loadLeavePage() {
  try {
    const [userData, leaveData] = await Promise.all([
      api('/employees'),
      api('/leaves')
    ]);

    employees = userData.employees || [];
    leaves = leaveData.leaves || [];

    renderEmployeeOptions();
    renderLeaveRows(leaveSearch.value);
  } catch (error) {
    showPageError(error.message);
    leavesBody.innerHTML = `
      <tr>
        <td colspan="5" class="py-10 text-center text-red-600">
          Could not load leave records.
        </td>
      </tr>`;
  }
}

leaveSearch.addEventListener('input', event => {
  renderLeaveRows(event.target.value);
});

leaveForm.addEventListener('submit', async event => {
  event.preventDefault();

  const saveButton = document.getElementById('save-leave');
  const formData = new FormData(leaveForm);
  const leaveRecord = {
    employee_id: Number(formData.get('employee_id')),
    leave_type: formData.get('leave_type'),
    start_date: formData.get('start_date'),
    end_date: formData.get('end_date'),
    reason: formData.get('reason').trim()
  };

  successMessage.classList.add('hidden');
  saveButton.disabled = true;
  saveButton.textContent = 'Saving…';

  try {
    await api('/leaves', {
      method: 'POST',
      body: JSON.stringify(leaveRecord)
    });

    leaveForm.reset();
    successMessage.textContent = 'Leave has been recorded for the employee.';
    successMessage.classList.remove('hidden');
    await loadLeavePage();
  } catch (error) {
    showPageError(error.message);
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = 'Save leave record';
  }
});

loadLeavePage();
