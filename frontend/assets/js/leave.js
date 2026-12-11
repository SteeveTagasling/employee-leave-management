let employees = [];
let leaves = [];
let leaveTypes = [];

const leaveForm = document.getElementById('leave-form');
const employeeSelect = document.getElementById('employee-id');
const leaveTypeSelect = document.getElementById('leave-type-select');
const saveLeaveButton = document.getElementById('save-leave');
const leaveSearch = document.getElementById('leave-search');
const leaveTabs = document.getElementById('leave-tabs');
const leaveTabPanes = document.getElementById('leave-tab-panes');
const successMessage = document.getElementById('page-success');
const leaveRecordModal = document.getElementById('leave-record-modal');
const recordLeaveButton = document.getElementById('record-leave-button');
const leaveFormError = document.getElementById('leave-form-error');
let activeLeaveTab = 'all';
let assignedLeaveTypes = [];
let employeeLeaveTypeRequest = 0;

function formatLeaveDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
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

function renderLeaveTypeOptions() {
  if (!employeeSelect.value) {
    leaveTypeSelect.innerHTML = '<option value="">Choose an employee first</option>';
    leaveTypeSelect.disabled = true;
    saveLeaveButton.disabled = true;
    return;
  }

  if (assignedLeaveTypes.length === 0) {
    leaveTypeSelect.innerHTML = '<option value="">No leave types assigned to this employee</option>';
    leaveTypeSelect.disabled = true;
    saveLeaveButton.disabled = true;
    return;
  }

  leaveTypeSelect.disabled = false;
  saveLeaveButton.disabled = false;
  leaveTypeSelect.innerHTML = `
    <option value="">Choose a leave type</option>
    ${assignedLeaveTypes.map(type => `
      <option value="${escapeHTML(type.name)}">${escapeHTML(type.name)} (${type.days_allowed} days)</option>`).join('')}`;
}

async function loadAssignedLeaveTypes() {
  const employeeId = Number(employeeSelect.value);
  const requestId = ++employeeLeaveTypeRequest;
  assignedLeaveTypes = [];
  leaveFormError.classList.add('hidden');

  if (!employeeId) {
    renderLeaveTypeOptions();
    return;
  }

  leaveTypeSelect.disabled = true;
  saveLeaveButton.disabled = true;
  leaveTypeSelect.innerHTML = '<option value="">Loading assigned leave types…</option>';

  try {
    const data = await api(`/employee-leave-types?employee_id=${employeeId}`);
    if (requestId !== employeeLeaveTypeRequest || Number(employeeSelect.value) !== employeeId) return;

    const assignmentsByType = new Map((data.assignments || []).map(assignment => (
      [Number(assignment.leave_type_id), Number(assignment.days_allowed)]
    )));
    assignedLeaveTypes = leaveTypes
      .filter(type => (
        assignmentsByType.has(Number(type.id))
        && assignmentsByType.get(Number(type.id)) > 0
        && (Number(type.is_active) === 1 || type.is_active === true)
      ))
      .map(type => ({
        ...type,
        days_allowed: assignmentsByType.get(Number(type.id))
      }));
    renderLeaveTypeOptions();
  } catch (error) {
    if (requestId !== employeeLeaveTypeRequest) return;
    leaveTypeSelect.innerHTML = '<option value="">Could not load assigned leave types</option>';
    leaveTypeSelect.disabled = true;
    saveLeaveButton.disabled = true;
    leaveFormError.textContent = error.message;
    leaveFormError.classList.remove('hidden');
  }
}

function renderLeaveTableRows(visibleLeaves, emptyMessage) {
  if (visibleLeaves.length === 0) {
    return `<tr><td colspan="5" class="py-8 text-center text-slate-400">${emptyMessage}</td></tr>`;
  }

  return visibleLeaves.map(leave => `
    <tr>
      <td>
        <span class="font-medium">${escapeHTML(leave.full_name)}</span><br>
        <span class="text-xs text-slate-400">${escapeHTML(leave.employee_no)}</span>
      </td>
      <td>${escapeHTML(formatLeaveType(leave.leave_type))}</td>
      <td>
        <span class="inline-block whitespace-nowrap bg-green-50 px-2 py-1 text-black">
          ${formatLeaveDate(leave.start_date)}
        </span>
      </td>
      <td>
        <span class="inline-block whitespace-nowrap bg-yellow-50 px-2 py-1 text-black">
          ${formatLeaveDate(leave.end_date)}
        </span>
      </td>
      <td class="max-w-xs">${escapeHTML(leave.reason)}</td>
    </tr>`).join('');
}

function renderLeaveTabs() {
  const activeTypes = leaveTypes.filter(type => Number(type.is_active) === 1 || type.is_active === true);
  const tabs = [
    { key: 'all', label: 'All', typeName: null },
    ...activeTypes.map(type => ({ key: `type-${Number(type.id)}`, label: type.name, typeName: type.name }))
  ];

  if (!tabs.some(tab => tab.key === activeLeaveTab)) {
    activeLeaveTab = 'all';
  }

  leaveTabs.innerHTML = tabs.map(tab => {
    const selected = tab.key === activeLeaveTab;
    const style = selected
      ? 'border border-blue-200 bg-blue-100 text-blue-950'
      : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-blue-50';

    return `
      <button id="leave-tab-${tab.key}" type="button" role="tab" data-leave-tab="${tab.key}"
        aria-selected="${selected}" aria-controls="leave-panel-${tab.key}" tabindex="${selected ? '0' : '-1'}"
        class="-mb-px px-4 py-2 text-sm font-medium transition ${style}">${escapeHTML(tab.label)}</button>`;
  }).join('');

  const searchTerm = leaveSearch.value.trim().toLowerCase();
  leaveTabPanes.innerHTML = tabs.map(tab => {
    const visibleLeaves = leaves.filter(leave => {
      const matchesType = tab.typeName === null || leave.leave_type === tab.typeName;
      const searchableText = `${leave.full_name} ${leave.employee_no} ${leave.leave_type}`.toLowerCase();
      return matchesType && searchableText.includes(searchTerm);
    });
    const emptyMessage = searchTerm
      ? 'No leave records match this search.'
      : tab.typeName
        ? 'No records for this leave type yet.'
        : 'No leave records found.';
    const hidden = tab.key !== activeLeaveTab;

    return `
      <div id="leave-panel-${tab.key}" role="tabpanel" aria-labelledby="leave-tab-${tab.key}"
        tabindex="0" class="${hidden ? 'hidden' : ''}">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[760px] border-collapse text-left text-sm [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium [&_th]:text-white/90 [&_td]:border-t [&_td]:border-slate-100 [&_td]:px-3 [&_td]:py-2.5">
            <thead class="bg-[#102a56] text-xs tracking-wide text-white">
              <tr>
                <th>Employee</th>
                <th>Type</th>
                <th>Start date</th>
                <th>End date</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>${renderLeaveTableRows(visibleLeaves, emptyMessage)}</tbody>
          </table>
        </div>
      </div>`;
  }).join('');
}

async function loadLeavePage() {
  try {
    const [employeeData, leaveData, typeData] = await Promise.all([
      api('/employees'),
      api('/leaves'),
      api('/leave-types')
    ]);

    employees = employeeData.employees || [];
    leaves = leaveData.leaves || [];
    leaveTypes = typeData.leave_types || [];

    renderEmployeeOptions();
    renderLeaveTypeOptions();
    renderLeaveTabs();
  } catch (error) {
    showPageError(error.message);
    leaveTabs.innerHTML = '';
    leaveTabPanes.innerHTML = '<p class="py-8 text-center text-red-600">Could not load leave records.</p>';
  }
}

async function openLeaveRecordModal() {
  leaveForm.reset();
  leaveFormError.classList.add('hidden');
  assignedLeaveTypes = [];
  renderLeaveTypeOptions();

  try {
    const typeData = await api('/leave-types');
    leaveTypes = typeData.leave_types || [];
    renderLeaveTabs();
    renderLeaveTypeOptions();
  } catch (error) {
    leaveFormError.textContent = error.message;
    leaveFormError.classList.remove('hidden');
  }

  leaveRecordModal.classList.remove('hidden');
  leaveRecordModal.classList.add('flex');
  employeeSelect.focus();
}

function closeLeaveRecordModal() {
  leaveRecordModal.classList.add('hidden');
  leaveRecordModal.classList.remove('flex');
  recordLeaveButton.focus();
}

recordLeaveButton.addEventListener('click', openLeaveRecordModal);
employeeSelect.addEventListener('change', loadAssignedLeaveTypes);
document.getElementById('close-leave-record-modal').addEventListener('click', closeLeaveRecordModal);
document.getElementById('cancel-leave-record').addEventListener('click', closeLeaveRecordModal);

leaveRecordModal.addEventListener('click', event => {
  if (event.target === leaveRecordModal) {
    closeLeaveRecordModal();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !leaveRecordModal.classList.contains('hidden')) {
    closeLeaveRecordModal();
  }
});

leaveSearch.addEventListener('input', event => {
  renderLeaveTabs();
});

leaveTabs.addEventListener('click', event => {
  const tab = event.target.closest('[data-leave-tab]');
  if (!tab) return;

  activeLeaveTab = tab.dataset.leaveTab;
  renderLeaveTabs();
  document.getElementById(`leave-tab-${activeLeaveTab}`).focus();
});

leaveTabs.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;

  const tabs = [...leaveTabs.querySelectorAll('[role="tab"]')];
  const currentIndex = tabs.findIndex(tab => tab.dataset.leaveTab === activeLeaveTab);
  let nextIndex = currentIndex;

  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
  if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = tabs.length - 1;

  event.preventDefault();
  activeLeaveTab = tabs[nextIndex].dataset.leaveTab;
  renderLeaveTabs();
  document.getElementById(`leave-tab-${activeLeaveTab}`).focus();
});

document.addEventListener('leave-types-updated', event => {
  leaveTypes = event.detail || [];
  renderLeaveTypeOptions();
  renderLeaveTabs();
});

leaveForm.addEventListener('submit', async event => {
  event.preventDefault();

  const formData = new FormData(leaveForm);
  const leaveRecord = {
    employee_id: Number(formData.get('employee_id')),
    leave_type: formData.get('leave_type'),
    start_date: formData.get('start_date'),
    end_date: formData.get('end_date'),
    reason: String(formData.get('reason') || '').trim()
  };

  leaveFormError.classList.add('hidden');
  successMessage.classList.add('hidden');
  saveLeaveButton.disabled = true;
  saveLeaveButton.textContent = 'Saving…';

  try {
    await api('/leaves', {
      method: 'POST',
      body: JSON.stringify(leaveRecord)
    });

    closeLeaveRecordModal();
    successMessage.textContent = 'Leave has been recorded for the employee.';
    successMessage.classList.remove('hidden');
    await loadLeavePage();
  } catch (error) {
    leaveFormError.textContent = error.message;
    leaveFormError.classList.remove('hidden');
  } finally {
    saveLeaveButton.disabled = false;
    saveLeaveButton.textContent = 'Save leave record';
  }
});

loadLeavePage();
