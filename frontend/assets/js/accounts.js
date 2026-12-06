let accounts = [];

const accountTableBody = document.getElementById('accounts-body');
const accountCount = document.getElementById('account-count');
const accountSearch = document.getElementById('account-search');

function renderAccounts(query = '') {
  const searchTerm = query.trim().toLowerCase();
  const visibleAccounts = accounts.filter(account => (
    `${account.full_name} ${account.username} ${account.employee_no} ${account.role}`
      .toLowerCase()
      .includes(searchTerm)
  ));

  accountCount.textContent = `${visibleAccounts.length} account${visibleAccounts.length === 1 ? '' : 's'}`;

  if (visibleAccounts.length === 0) {
    accountTableBody.innerHTML = `
      <tr>
        <td colspan="6" class="py-10 text-center text-slate-400">
          No accounts found.
        </td>
      </tr>`;
    return;
  }

  accountTableBody.innerHTML = visibleAccounts.map(account => {
    const isActive = Number(account.is_active) === 1 || account.is_active === true;
    const accountStatus = isActive ? 'Active' : 'Inactive';
    const statusClass = statusBadgeClass(isActive ? 'active' : 'inactive');
    const createdDate = new Date(account.created_at).toLocaleDateString();

    return `
      <tr>
        <td class="font-medium">${escapeHTML(account.full_name)}</td>
        <td>${escapeHTML(account.username)}</td>
        <td>${escapeHTML(account.employee_no)}</td>
        <td class="capitalize">${escapeHTML(account.role)}</td>
        <td><span class="${statusClass}">${accountStatus}</span></td>
        <td>${createdDate}</td>
      </tr>`;
  }).join('');
}

accountSearch.addEventListener('input', event => {
  renderAccounts(event.target.value);
});

api('/users')
  .then(data => {
    accounts = data.users || [];
    renderAccounts();
  })
  .catch(error => {
    accountTableBody.innerHTML = `
      <tr>
        <td colspan="6" class="py-10 text-center text-red-600">
          Could not load accounts.
        </td>
      </tr>`;
    showPageError(error.message);
  });
