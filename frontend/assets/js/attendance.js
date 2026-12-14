let attendanceRows = [];
const standardTimeIn = '08:00';
const standardTimeOut = '17:00';

const attendanceDate = document.getElementById('attendance-date');
const attendanceSearch = document.getElementById('attendance-search');
const attendanceBody = document.getElementById('attendance-body');
const attendanceCount = document.getElementById('attendance-count');
const attendanceMessage = document.getElementById('attendance-message');
const saveAttendanceButton = document.getElementById('save-attendance');

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isOnLeave(record) {
  return Number(record.on_leave) === 1 || record.on_leave === true || record.status === 'on_leave';
}

function updateAttendanceSummary() {
  const counts = attendanceRows.reduce((summary, record) => {
    if (isOnLeave(record)) {
      summary.onLeave += 1;
    } else if (record.status === 'present') {
      summary.present += 1;
    } else if (record.status === 'late') {
      summary.late += 1;
    } else if (record.status === 'absent') {
      summary.absent += 1;
    } else {
      summary.notRecorded += 1;
    }

    return summary;
  }, { present: 0, late: 0, absent: 0, onLeave: 0, notRecorded: 0 });

  document.getElementById('present-count').textContent = counts.present;
  document.getElementById('late-count').textContent = counts.late;
  document.getElementById('absent-count').textContent = counts.absent;
  document.getElementById('on-leave-count').textContent = counts.onLeave;
  document.getElementById('not-recorded-count').textContent = counts.notRecorded;
}

function renderAttendanceRows() {
  const searchTerm = attendanceSearch.value.trim().toLowerCase();
  const visibleRows = attendanceRows.filter(record => (
    `${record.employee_no} ${record.full_name} ${record.department || ''} ${record.job_title || ''}`
      .toLowerCase()
      .includes(searchTerm)
  ));

  attendanceCount.textContent = `Showing ${visibleRows.length} of ${attendanceRows.length} employees`;
  updateAttendanceSummary();

  if (visibleRows.length === 0) {
    attendanceBody.innerHTML = `
      <tr>
        <td colspan="6" class="px-4 py-8 text-center text-slate-400">
          No employees match this search.
        </td>
      </tr>`;
    return;
  }

  attendanceBody.innerHTML = visibleRows.map(record => {
    const onLeave = isOnLeave(record);
    const absent = record.status === 'absent';
    const inputDisabled = onLeave || absent;
    const inputClass = `w-24 border border-slate-300 px-2 py-1 text-xs outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100 ${inputDisabled ? 'bg-slate-100 text-slate-400' : 'bg-white text-slate-700'}`;

    return `
      <tr data-employee-id="${Number(record.employee_id)}" class="hover:bg-blue-50/50">
        <td class="whitespace-nowrap px-3 py-2.5 text-slate-500">${escapeHTML(record.employee_no)}</td>
        <td class="px-3 py-2.5 font-medium text-slate-900">${escapeHTML(record.full_name)}</td>
        <td class="px-3 py-2.5">${escapeHTML(record.department || '—')}</td>
        <td class="px-3 py-2.5">
          <input type="time" data-attendance-field="time_in" value="${escapeHTML(String(record.time_in || '').slice(0, 5))}" ${inputDisabled ? 'disabled' : ''} class="${inputClass}" aria-label="Time in for ${escapeHTML(record.full_name)}">
        </td>
        <td class="px-3 py-2.5">
          <input type="time" data-attendance-field="time_out" value="${escapeHTML(String(record.time_out || '').slice(0, 5))}" ${inputDisabled ? 'disabled' : ''} class="${inputClass}" aria-label="Time out for ${escapeHTML(record.full_name)}">
        </td>
        <td class="px-3 py-2.5">
          ${onLeave
            ? '<span class="bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-900">On Leave</span>'
            : `<select data-attendance-field="status" class="w-28 border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100" aria-label="Attendance status for ${escapeHTML(record.full_name)}">
                <option value="" ${!record.status ? 'selected' : ''}>Not recorded</option>
                <option value="present" ${record.status === 'present' ? 'selected' : ''}>Present</option>
                <option value="late" ${record.status === 'late' ? 'selected' : ''}>Late</option>
                <option value="absent" ${record.status === 'absent' ? 'selected' : ''}>Absent</option>
              </select>`}
        </td>
      </tr>`;
  }).join('');
}

async function loadAttendance() {
  const selectedDate = attendanceDate.value;
  if (!selectedDate) return;

  document.getElementById('page-error').classList.add('hidden');
  saveAttendanceButton.disabled = true;
  attendanceBody.innerHTML = `
    <tr>
      <td colspan="6" class="px-4 py-8 text-center text-slate-400">Loading attendance…</td>
    </tr>`;

  try {
    const result = await api(`/attendance?date=${encodeURIComponent(selectedDate)}`);
    attendanceRows = result.attendance || [];
    renderAttendanceRows();
  } catch (error) {
    attendanceRows = [];
    attendanceCount.textContent = 'Could not load attendance';
    attendanceBody.innerHTML = `
      <tr>
        <td colspan="6" class="px-4 py-8 text-center text-red-600">Could not load attendance records.</td>
      </tr>`;
    showPageError(error.message);
    updateAttendanceSummary();
  } finally {
    saveAttendanceButton.disabled = false;
  }
}

attendanceBody.addEventListener('input', event => {
  const field = event.target.dataset.attendanceField;
  if (!['time_in', 'time_out'].includes(field)) return;

  const row = event.target.closest('[data-employee-id]');
  const record = attendanceRows.find(item => Number(item.employee_id) === Number(row?.dataset.employeeId));
  if (record) record[field] = event.target.value || null;
});

attendanceBody.addEventListener('change', event => {
  const row = event.target.closest('[data-employee-id]');
  const record = attendanceRows.find(item => Number(item.employee_id) === Number(row?.dataset.employeeId));
  if (!record) return;

  if (event.target.dataset.attendanceField === 'time_in') {
    record.time_in = event.target.value || null;

    if (record.time_in) {
      record.status = record.time_in > standardTimeIn ? 'late' : 'present';
    } else {
      record.status = '';
      record.time_out = null;
      row.querySelector('[data-attendance-field="time_out"]').value = '';
    }

    row.querySelector('[data-attendance-field="status"]').value = record.status;
    updateAttendanceSummary();
    return;
  }

  if (event.target.dataset.attendanceField !== 'status') return;

  record.status = event.target.value;
  const isAbsent = record.status === 'absent';
  const clearTimes = isAbsent || record.status === '';
  if (record.status === 'present') {
    record.time_in = standardTimeIn;
    record.time_out = standardTimeOut;
  } else if (clearTimes) {
    record.time_in = null;
    record.time_out = null;
  }

  row.querySelectorAll('[data-attendance-field="time_in"], [data-attendance-field="time_out"]').forEach(input => {
    input.disabled = isAbsent;
    input.value = input.dataset.attendanceField === 'time_in'
      ? record.time_in || ''
      : record.time_out || '';
    input.classList.toggle('bg-slate-100', isAbsent);
    input.classList.toggle('text-slate-400', isAbsent);
    input.classList.toggle('bg-white', !isAbsent);
    input.classList.toggle('text-slate-700', !isAbsent);
  });
  updateAttendanceSummary();
});

attendanceDate.addEventListener('change', () => {
  attendanceMessage.classList.add('hidden');
  loadAttendance();
});

attendanceSearch.addEventListener('input', renderAttendanceRows);

saveAttendanceButton.addEventListener('click', async () => {
  saveAttendanceButton.disabled = true;
  attendanceMessage.classList.add('hidden');
  document.getElementById('page-error').classList.add('hidden');

  const records = attendanceRows
    .filter(record => !isOnLeave(record))
    .map(record => ({
      employee_id: Number(record.employee_id),
      time_in: record.time_in || '',
      time_out: record.time_out || '',
      status: record.status || ''
    }));

  try {
    await api('/attendance', {
      method: 'PUT',
      body: JSON.stringify({
        attendance_date: attendanceDate.value,
        records
      })
    });
    attendanceMessage.textContent = 'Attendance saved for this date.';
    attendanceMessage.classList.remove('hidden');
    await loadAttendance();
  } catch (error) {
    showPageError(error.message);
    saveAttendanceButton.disabled = false;
  }
});

attendanceDate.value = localDateKey();
loadAttendance();
