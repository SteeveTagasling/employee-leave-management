let calendarLeaves = [];
let displayedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

const calendarGrid = document.getElementById('calendar-grid');
const monthLabel = document.getElementById('calendar-month-label');
const monthSummary = document.getElementById('calendar-month-summary');
const upcomingList = document.getElementById('upcoming-list');

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatFullDate(value) {
  return parseLocalDate(value).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
}

function formatLeaveType(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, character => character.toUpperCase());
}

function getLeavesForDate(day) {
  const key = dateKey(day);

  return calendarLeaves
    .filter(leave => leave.start_date <= key && leave.end_date >= key)
    .sort((first, second) => (
      first.full_name.localeCompare(second.full_name, undefined, { sensitivity: 'base' })
    ));
}

function renderCalendarDay(day) {
  const currentMonth = day.getMonth() === displayedMonth.getMonth();
  const today = dateKey(day) === dateKey(new Date());
  const dayLeaves = getLeavesForDate(day);
  const dayNumberClass = today
    ? 'grid h-5 w-5 place-items-center bg-blue-100 text-xs font-semibold text-blue-950'
    : currentMonth
      ? 'grid h-5 w-5 place-items-center text-xs text-slate-700'
      : 'grid h-5 w-5 place-items-center text-xs text-slate-300';
  const cellClass = currentMonth
    ? 'min-h-24 border-b border-r border-slate-200 bg-white p-1'
    : 'min-h-24 border-b border-r border-slate-200 bg-slate-50 p-1';

  const leaveItems = dayLeaves.map(leave => {
    const leaveType = formatLeaveType(leave.leave_type);
    const label = `${leave.full_name} — ${leaveType}: ${formatFullDate(leave.start_date)} to ${formatFullDate(leave.end_date)}`;

    return `
      <div
        class="border-l-2 border-[#102a56] bg-blue-50 px-1 py-0.5 text-left text-[9px] leading-tight text-slate-700"
        title="${escapeHTML(label)}"
      >
        <span class="block truncate font-semibold">${escapeHTML(leave.full_name)}</span>
        <span class="block truncate text-slate-500">${escapeHTML(leaveType)}</span>
      </div>`;
  }).join('');

  return `
    <div role="gridcell" aria-label="${formatFullDate(dateKey(day))}" class="${cellClass}">
      <div class="${dayNumberClass}">${day.getDate()}</div>
      <div class="mt-1 max-h-16 space-y-0.5 overflow-y-auto">
        ${leaveItems}
      </div>
    </div>`;
}

function renderUpcomingLeaves() {
  const today = dateKey(new Date());
  const upcomingLeaves = calendarLeaves
    .filter(leave => leave.start_date >= today)
    .sort((first, second) => first.start_date.localeCompare(second.start_date))
    .slice(0, 5);

  if (upcomingLeaves.length === 0) {
    upcomingList.innerHTML = '<p class="py-6 text-sm text-slate-400">No upcoming leave records.</p>';
    return;
  }

  upcomingList.innerHTML = upcomingLeaves.map(leave => `
    <div class="flex items-start justify-between gap-2 py-3">
      <div class="min-w-0">
        <p class="truncate text-sm font-medium">${escapeHTML(leave.full_name)}</p>
        <p class="text-xs text-slate-500">${escapeHTML(formatLeaveType(leave.leave_type))}</p>
      </div>
      <span class="max-w-[58%] shrink-0 bg-slate-100 px-2 py-1 text-right text-[10px] leading-snug text-slate-600">
        ${formatFullDate(leave.start_date)}${leave.start_date !== leave.end_date
          ? ` – ${formatFullDate(leave.end_date)}`
          : ''}
      </span>
    </div>`).join('');
}

function renderCalendar() {
  const year = displayedMonth.getFullYear();
  const month = displayedMonth.getMonth();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);
  const startKey = dateKey(monthStart);
  const endKey = dateKey(monthEnd);
  const monthLeaves = calendarLeaves.filter(leave => (
    leave.start_date <= endKey && leave.end_date >= startKey
  ));
  const firstGridDay = new Date(year, month, 1 - monthStart.getDay());
  const daysInMonth = monthEnd.getDate();
  const totalDays = Math.ceil((monthStart.getDay() + daysInMonth) / 7) * 7;
  const days = Array.from({ length: totalDays }, (_, index) => (
    new Date(firstGridDay.getFullYear(), firstGridDay.getMonth(), firstGridDay.getDate() + index)
  ));

  monthLabel.textContent = displayedMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });
  monthSummary.textContent = `${monthLeaves.length} leave record${monthLeaves.length === 1 ? '' : 's'} this month`;
  calendarGrid.setAttribute('aria-label', `${monthLabel.textContent} leave calendar`);
  calendarGrid.innerHTML = Array.from({ length: totalDays / 7 }, (_, weekIndex) => {
    const week = days.slice(weekIndex * 7, weekIndex * 7 + 7);

    return `
      <div role="row" class="grid grid-cols-7">
        ${week.map(renderCalendarDay).join('')}
      </div>`;
  }).join('');
  renderUpcomingLeaves();
}

document.getElementById('previous-month').addEventListener('click', () => {
  displayedMonth = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() - 1, 1);
  renderCalendar();
});

document.getElementById('next-month').addEventListener('click', () => {
  displayedMonth = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() + 1, 1);
  renderCalendar();
});

document.getElementById('today-button').addEventListener('click', () => {
  displayedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  renderCalendar();
});

api('/leaves')
  .then(data => {
    calendarLeaves = data.leaves || [];
    renderCalendar();
  })
  .catch(error => {
    showPageError(error.message);
    monthLabel.textContent = 'Calendar unavailable';
    calendarGrid.innerHTML = `
      <div class="border-b border-slate-200 p-8 text-center text-sm text-slate-500">
        Could not load leave records.
      </div>`;
    upcomingList.innerHTML = '<p class="py-6 text-sm text-slate-500">Could not load leave schedule.</p>';
  });
