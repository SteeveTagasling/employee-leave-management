let accounts = [];
let availableEmployees = [];

const accountSearch = document.getElementById('account-search');
const accountTabs = document.getElementById('account-tabs');
const accountTabPanes = document.getElementById('account-tab-panes');
const accountModal = document.getElementById('account-modal');
const accountForm = document.getElementById('account-form');
const accountFormError = document.getElementById('account-form-error');
const employeeSelect = document.getElementById('account-employee-id');
const employeeField = document.getElementById('account-employee-field');
const adminDisplayNameField = document.getElementById('admin-display-name-field');
const adminDisplayNameInput = document.getElementById('account-display-name');
const accountPassword = document.getElementById('account-password');
const accountStatusField = document.getElementById('account-status-field');
const accountStatusSelect = document.getElementById('account-status');
const saveAccountButton = document.getElementById('save-account');
const addAccountButton = document.getElementById('add-account-button');
const manageAdminButton = document.getElementById('manage-admin-button');
let activeAccountRole = 'admin';
let editingAccountId = null;
let accountCreationRole = 'employee';

function renderAccountRows(visibleAccounts, role) {
  const showUpdateAction = role === 'employee';

  if (visibleAccounts.length === 0) {
    return `
      <tr>
        <td colspan="${showUpdateAction ? '6' : '5'}" class="py-10 text-center text-slate-400">
          No accounts found.
        </td>
      </tr>`;
  }

  return visibleAccounts.map(account => {
    const isActive = Number(account.is_active) === 1 || account.is_active === true;
    const accountStatus = isActive ? 'Active' : 'Inactive';
    const statusClass = statusBadgeClass(isActive ? 'active' : 'inactive');

    return `
      <tr>
        <td class="font-medium">${escapeHTML(account.full_name || account.username)}</td>
        <td>${escapeHTML(account.username)}</td>
        <td>${escapeHTML(account.employee_no || '—')}</td>
        <td class="capitalize">${escapeHTML(account.role)}</td>
        <td><span class="${statusClass}">${accountStatus}</span></td>
        ${showUpdateAction ? `<td><button type="button" data-update-account="${Number(account.id)}" class="bg-yellow-400 px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-yellow-500">Update</button></td>` : ''}
      </tr>`;
  }).join('');
}

function renderAccounts(query = accountSearch.value) {
  const searchTerm = query.trim().toLowerCase();
  const searchableAccounts = accounts.filter(account => (
    `${account.full_name || ''} ${account.username} ${account.employee_no || ''} ${account.role}`
      .toLowerCase()
      .includes(searchTerm)
  ));

  const roles = [
    { key: 'admin', label: 'Admin' },
    { key: 'employee', label: 'Employee' }
  ];

  accountTabs.innerHTML = roles.map(role => {
    const selected = role.key === activeAccountRole;
    const style = selected
      ? 'border border-blue-200 bg-blue-100 text-blue-950'
      : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-blue-50';

    return `
      <button id="account-tab-${role.key}" type="button" role="tab" data-account-role="${role.key}"
        aria-selected="${selected}" aria-controls="account-panel-${role.key}" tabindex="${selected ? '0' : '-1'}"
        class="-mb-px px-4 py-2 text-sm font-medium transition ${style}">${role.label}</button>`;
  }).join('');

  accountTabPanes.innerHTML = roles.map(role => {
    const roleAccounts = searchableAccounts.filter(account => account.role === role.key);
    const hidden = role.key !== activeAccountRole;
    const actionColumn = role.key === 'employee' ? '<th>Action</th>' : '';

    return `
      <div id="account-panel-${role.key}" role="tabpanel" aria-labelledby="account-tab-${role.key}"
        tabindex="0" class="${hidden ? 'hidden' : ''}">
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium [&_th]:text-white/90 [&_td]:border-t [&_td]:border-slate-100 [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-sm">
            <thead class="bg-[#102a56] text-xs tracking-wide text-white">
              <tr>
                <th>Account holder</th>
                <th>Username</th>
                <th>Employee number</th>
                <th>Role</th>
                <th>Account status</th>
                ${actionColumn}
              </tr>
            </thead>
            <tbody>${renderAccountRows(roleAccounts, role.key)}</tbody>
          </table>
        </div>
      </div>`;
  }).join('');

}

function renderAvailableEmployees() {
  const candidates = availableEmployees.filter(employee => (
    employee.employment_status === 'active' && employee.role === 'unassigned'
  ));

  if (candidates.length === 0) {
    employeeSelect.innerHTML = '<option value="">No active employees without accounts</option>';
    saveAccountButton.disabled = true;
    return;
  }

  saveAccountButton.disabled = false;
  employeeSelect.innerHTML = `
    <option value="">Choose an employee</option>
    ${candidates.map(employee => `
      <option value="${Number(employee.id)}">
        ${escapeHTML(employee.full_name)} (${escapeHTML(employee.employee_no)})
      </option>`).join('')}`;
}

function openAccountModal(account = null, creationRole = 'employee') {
  accountForm.reset();
  accountFormError.classList.add('hidden');
  editingAccountId = account ? Number(account.id) : null;
  const isEditing = editingAccountId !== null;
  accountCreationRole = creationRole;
  const isAdminCreation = !isEditing && creationRole === 'admin';

  document.getElementById('account-modal-title').textContent = isEditing
    ? 'Update Employee Account'
    : isAdminCreation
      ? 'Create Admin Account'
      : 'Create Employee Account';
  document.getElementById('account-modal-description').textContent = isEditing
    ? 'Update the username, password, or account status.'
    : isAdminCreation
      ? 'Create a login account for an administrator.'
      : 'Link a login account to an employee record.';
  employeeField.classList.toggle('hidden', isEditing || isAdminCreation);
  employeeSelect.disabled = isEditing || isAdminCreation;
  employeeSelect.required = !isEditing && !isAdminCreation;
  adminDisplayNameField.classList.toggle('hidden', !isAdminCreation);
  adminDisplayNameInput.disabled = !isAdminCreation;
  adminDisplayNameInput.required = isAdminCreation;
  accountStatusField.classList.toggle('hidden', !isEditing);
  document.getElementById('account-password-label').textContent = isEditing
    ? 'New password (optional)'
    : 'Initial password';
  document.getElementById('account-password-help').classList.toggle('hidden', !isEditing);
  accountPassword.required = !isEditing;
  accountPassword.placeholder = isEditing
    ? 'Leave blank to keep current password'
    : 'At least 8 characters';
  saveAccountButton.textContent = isEditing ? 'Save changes' : 'Create account';

  if (isEditing) {
    document.getElementById('account-username').value = account.username;
    accountStatusSelect.value = Number(account.is_active) === 1 || account.is_active === true ? '1' : '0';
    saveAccountButton.disabled = false;
  } else if (isAdminCreation) {
    saveAccountButton.disabled = false;
  } else {
    renderAvailableEmployees();
  }

  accountModal.classList.remove('hidden');
  accountModal.classList.add('flex');
  const firstField = isEditing
    ? document.getElementById('account-username')
    : isAdminCreation
      ? adminDisplayNameInput
      : employeeSelect;
  firstField.focus();
}

function closeAccountModal() {
  accountModal.classList.add('hidden');
  accountModal.classList.remove('flex');
  editingAccountId = null;
  addAccountButton.focus();
}

accountSearch.addEventListener('input', event => {
  renderAccounts(event.target.value);
});

accountTabs.addEventListener('click', event => {
  const tab = event.target.closest('[data-account-role]');
  if (!tab) return;

  activeAccountRole = tab.dataset.accountRole;
  renderAccounts();
  document.getElementById(`account-tab-${activeAccountRole}`).focus();
});

accountTabs.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;

  const tabs = [...accountTabs.querySelectorAll('[role="tab"]')];
  const currentIndex = tabs.findIndex(tab => tab.dataset.accountRole === activeAccountRole);
  let nextIndex = currentIndex;

  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
  if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = tabs.length - 1;

  event.preventDefault();
  activeAccountRole = tabs[nextIndex].dataset.accountRole;
  renderAccounts();
  document.getElementById(`account-tab-${activeAccountRole}`).focus();
});

addAccountButton.addEventListener('click', () => openAccountModal());
manageAdminButton.addEventListener('click', () => openAccountModal(null, 'admin'));
accountTabPanes.addEventListener('click', event => {
  const button = event.target.closest('[data-update-account]');
  if (!button) return;

  const account = accounts.find(item => Number(item.id) === Number(button.dataset.updateAccount));
  if (account) openAccountModal(account);
});
document.getElementById('close-account-modal').addEventListener('click', closeAccountModal);
document.getElementById('cancel-account-form').addEventListener('click', closeAccountModal);

accountModal.addEventListener('click', event => {
  if (event.target === accountModal) {
    closeAccountModal();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !accountModal.classList.contains('hidden')) {
    closeAccountModal();
  }
});

accountForm.addEventListener('submit', async event => {
  event.preventDefault();

  const formData = new FormData(accountForm);
  const accountData = Object.fromEntries(formData.entries());
  const isEditing = editingAccountId !== null;
  const creationRole = accountCreationRole;
  if (isEditing) accountData.id = editingAccountId;
  else accountData.role = creationRole;
  accountFormError.classList.add('hidden');
  saveAccountButton.disabled = true;
  saveAccountButton.textContent = isEditing ? 'Saving…' : 'Creating…';

  try {
    const result = await api('/users', {
      method: isEditing ? 'PATCH' : 'POST',
      body: JSON.stringify(accountData)
    });

    if (isEditing) {
      accounts = accounts.map(account => (
        Number(account.id) === Number(result.user.id) ? result.user : account
      ));
    } else {
      accounts.push(result.user);
      activeAccountRole = result.user.role;
      if (result.user.role === 'employee') {
        availableEmployees = availableEmployees.filter(employee => (
          Number(employee.id) !== Number(result.user.employee_id)
        ));
      }
    }

    renderAccounts(accountSearch.value);
    accountForm.reset();
    closeAccountModal();
  } catch (error) {
    accountFormError.textContent = error.message;
    accountFormError.classList.remove('hidden');
  } finally {
    saveAccountButton.disabled = false;
    saveAccountButton.textContent = isEditing
      ? 'Save changes'
      : creationRole === 'admin'
        ? 'Create admin account'
        : 'Create account';
    if (!isEditing && creationRole === 'employee') {
      renderAvailableEmployees();
    }
  }
});

Promise.all([api('/users'), api('/employees')])
  .then(([userData, employeeData]) => {
    accounts = userData.users || [];
    availableEmployees = employeeData.employees || [];
    renderAccounts();
  })
  .catch(error => {
    accountTabs.innerHTML = '';
    accountTabPanes.innerHTML = '<p class="py-10 text-center text-red-600">Could not load accounts.</p>';
    showPageError(error.message);
  });
