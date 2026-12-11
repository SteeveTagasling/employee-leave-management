const formatFullDate = date => new Date(`${date}T00:00:00`)
  .toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

const titleCase = value => String(value || '')
  .replaceAll('_', ' ')
  .replace(/\b\w/g, character => character.toUpperCase());

function renderRecentLeaves(leaves) {
  const tableBody = document.getElementById('recent-leaves');

  if (leaves.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="4" class="py-8 text-center text-slate-400">
          No leave records yet.
        </td>
      </tr>`;
    return;
  }

  tableBody.innerHTML = leaves.map(leave => `
    <tr>
      <td>
        <span class="font-medium">${escapeHTML(leave.full_name)}</span><br>
        <span class="text-xs text-slate-400">${escapeHTML(leave.employee_no)}</span>
      </td>
      <td>${escapeHTML(titleCase(leave.leave_type))}</td>
      <td>
        <span class="inline-block whitespace-nowrap bg-green-50 px-2 py-1 text-black">
          ${formatFullDate(leave.start_date)}
        </span>
      </td>
      <td>
        <span class="inline-block whitespace-nowrap bg-yellow-50 px-2 py-1 text-black">
          ${formatFullDate(leave.end_date)}
        </span>
      </td>
    </tr>`).join('');
}

function renderUpcomingLeaves(leaves, today) {
  const upcomingList = document.getElementById('upcoming-list');
  const upcomingLeaves = leaves
    .filter(leave => leave.start_date >= today)
    .sort((first, second) => first.start_date.localeCompare(second.start_date))
    .slice(0, 5);

  if (upcomingLeaves.length === 0) {
    upcomingList.innerHTML = `
      <p class="py-6 text-sm text-slate-400">No upcoming leave records.</p>`;
    return;
  }

  upcomingList.innerHTML = upcomingLeaves.map(leave => `
    <div class="flex items-center justify-between gap-3 py-3">
      <div class="min-w-0">
        <p class="truncate text-sm font-medium">${escapeHTML(leave.full_name)}</p>
        <p class="text-xs text-slate-500">${escapeHTML(titleCase(leave.leave_type))}</p>
      </div>
      <span class="whitespace-nowrap rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">
        ${formatFullDate(leave.start_date)}${leave.start_date !== leave.end_date
          ? ` – ${formatFullDate(leave.end_date)}`
          : ''}
      </span>
    </div>`).join('');
}

async function loadDashboard() {
  if (user?.full_name) {
    document.getElementById('greeting-name').textContent = user.full_name.split(' ')[0];
  }

  try {
    const [leaveData, userData] = await Promise.all([
      api('/leaves'),
      api('/employees')
    ]);
    const leaves = leaveData.leaves || [];
    const employees = userData.employees || [];
    const today = new Date().toISOString().slice(0, 10);
    const employeesOnLeave = leaves.filter(leave => (
      leave.start_date <= today && leave.end_date >= today
    ));
    const futureLeaves = leaves.filter(leave => leave.start_date > today);
    const activeEmployees = employees.filter(employee => employee.employment_status === 'active');

    document.getElementById('leave-count').textContent = leaves.length;
    document.getElementById('today-count').textContent = employeesOnLeave.length;
    document.getElementById('upcoming-count').textContent = futureLeaves.length;
    document.getElementById('employee-count').textContent = activeEmployees.length;

    const recentLeaves = [...leaves]
      .sort((first, second) => second.created_at.localeCompare(first.created_at))
      .slice(0, 6);

    renderRecentLeaves(recentLeaves);
    renderUpcomingLeaves(leaves, today);
  } catch (error) {
    showPageError(error.message);
  }
}

loadDashboard();
