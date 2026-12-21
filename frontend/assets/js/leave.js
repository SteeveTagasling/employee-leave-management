let employees = [];

const leaveSearch = document.getElementById('leave-search');
const leaveTabs = document.getElementById('leave-tabs');
const previousEmployees = document.getElementById('previous-employees');
const nextEmployees = document.getElementById('next-employees');
const leaveTabPanes = document.getElementById('leave-tab-panes');
const employeeMessage = document.getElementById('employee-message');
let selectedEmployeeId = null;
let matchingEmployees = [];
let selectedIndex = 0;
let tabsPerPage = 1;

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

function filterEmployeeTabs() {
  const searchTerm = leaveSearch.value.trim().toLowerCase();
  matchingEmployees = employees.filter(employee =>
    [employee.full_name, employee.employee_no, employee.job_title, employee.department]
      .join(' ').toLowerCase().includes(searchTerm)
  );
  const index = matchingEmployees.findIndex(employee => Number(employee.id) === selectedEmployeeId);
  renderLeaveTabs(Math.max(0, index));
}

function renderLeaveTabs(index) {
  selectedIndex = index;
  const selected = matchingEmployees[index];
  selectedEmployeeId = selected ? Number(selected.id) : null;
  employeeMessage.hidden = Boolean(selected);
  leaveTabPanes.hidden = !selected;

  const start = Math.floor(index / tabsPerPage) * tabsPerPage;
  const page = matchingEmployees.slice(start, start + tabsPerPage);
  previousEmployees.disabled = start === 0;
  nextEmployees.disabled = start + tabsPerPage >= matchingEmployees.length;
  leaveTabs.style.gridTemplateColumns = `repeat(${tabsPerPage}, minmax(0, 1fr))`;
  leaveTabs.innerHTML = page.map((employee, offset) => {
    const id = Number(employee.id);
    const active = id === selectedEmployeeId;
    const name = escapeHTML(employee.full_name);
    const number = escapeHTML(employee.employee_no);
    const status = employee.employment_status === 'inactive' ? ' · Inactive' : '';
    return `
      <button id="leave-tab-${id}" type="button" role="tab" data-leave-tab="${start + offset}"
        aria-selected="${active}" aria-controls="leave-tab-panes" tabindex="${active ? '0' : '-1'}"
        title="${name} (${number})${status}">
        <span class="employee-tab-name">${name}</span>
        <span class="employee-tab-meta"><span>${number}</span>${status}</span>
      </button>`;
  }).join('');

  if (!selected) {
    leaveCard.load(null);
    leaveTabPanes.removeAttribute('aria-labelledby');
    employeeMessage.textContent = leaveSearch.value.trim() ? 'No employees match this search.' : 'No employees found.';
    return;
  }

  const tab = document.getElementById(`leave-tab-${selectedEmployeeId}`);
  if (leaveTabPanes.getAttribute('aria-labelledby') !== tab.id) {
    leaveTabPanes.setAttribute('aria-labelledby', tab.id);
    leaveCard.load(selected);
  }
}

async function loadLeavePage(firstId) {
  try {
    const data = await api('/employees');
    employees = data.employees || [];
    if (firstId) {
      leaveSearch.value = '';
      selectedEmployeeId = Number(firstId);
      leaveTabPanes.removeAttribute('aria-labelledby');
    }
    filterEmployeeTabs();
  } catch (error) {
    showPageError(error.message);
    employeeMessage.textContent = 'Could not load employee records.';
  }
}

leaveSearch.addEventListener('input', filterEmployeeTabs);

const tabResizeObserver = new ResizeObserver(([entry]) => {
  const capacity = Math.max(1, Math.floor(entry.contentRect.width / 180));
  if (capacity === tabsPerPage) return;
  tabsPerPage = capacity;
  if (!matchingEmployees.length) return;
  const restoreFocus = leaveTabs.contains(document.activeElement);
  renderLeaveTabs(selectedIndex);
  if (restoreFocus) leaveTabs.querySelector('[aria-selected="true"]').focus();
});
tabResizeObserver.observe(leaveTabs);

function changeEmployeePage(direction) {
  const page = Math.floor(selectedIndex / tabsPerPage);
  renderLeaveTabs((page + direction) * tabsPerPage);
}

previousEmployees.addEventListener('click', () => changeEmployeePage(-1));
nextEmployees.addEventListener('click', () => changeEmployeePage(1));

function selectEmployeeTab(index) {
  renderLeaveTabs(index);
  document.getElementById(`leave-tab-${selectedEmployeeId}`).focus();
}

leaveTabs.addEventListener('click', event => {
  const tab = event.target.closest('[data-leave-tab]');
  if (tab) selectEmployeeTab(Number(tab.dataset.leaveTab));
});

leaveTabs.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;

  const count = matchingEmployees.length;
  let nextIndex = selectedIndex;

  if (event.key === 'ArrowRight') nextIndex = (selectedIndex + 1) % count;
  if (event.key === 'ArrowLeft') nextIndex = (selectedIndex - 1 + count) % count;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = count - 1;

  event.preventDefault();
  selectEmployeeTab(nextIndex);
});

document.addEventListener('leave-types-updated', () => {
  if (selectedEmployeeId !== null) leaveCard.load(matchingEmployees[selectedIndex]);
});

setupLeaveImport(loadLeavePage);
loadLeavePage();
