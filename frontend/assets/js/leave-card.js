const leaveCard = (() => {
  const rows = document.getElementById('leave-history-rows');
  const totals = document.getElementById('card-totals');
  const yearSelect = document.getElementById('card-year');
  const allowances = document.querySelector('.card-allowances');
  const allowanceYear = document.getElementById('allowance-year');
  const allowanceList = document.getElementById('allowance-list');
  const importedYears = new Set();
  const help = document.getElementById('card-help');
  const warning = document.getElementById('card-warning');
  const grid = document.querySelector('.card-grid');
  const add = document.getElementById('add-card-entry');
  const print = document.getElementById('print-card');
  const dialog = document.getElementById('card-dialog');
  const form = document.getElementById('card-form');
  const details = document.getElementById('card-details');
  const particulars = document.getElementById('card-particulars');
  const amountHelp = document.getElementById('card-amount-help');
  const linked = document.getElementById('linked-leave');
  const error = document.getElementById('card-error');
  const save = document.getElementById('save-card-entry');
  const remove = document.getElementById('delete-card-entry');
  const previewLabel = document.getElementById('entry-preview-label');
  const limitMessage = document.getElementById('card-limit');
  let submitting = false;
  const categories = ['vacation', 'sick'];
  const columns = { earned: 'Earned', paid: 'With pay', unpaid: 'Without pay' };
  let employee;
  let choices = [];
  let assignedTypes = [];
  let originalEntry;
  let savedBalances;
  let defaultCredit;
  let entries = [];
  let editing;
  let request = 0;

  document.getElementById('card-amounts').innerHTML = categories.map(type => `
    <fieldset>
      <legend>${type === 'vacation' ? 'Vacation' : 'Sick'} leave</legend>
      <div>${Object.entries(columns).map(([key, label]) => `
        <label>${label}<input type="number" name="${type}_${key}" step="0.001" min="0" max="999999.999" placeholder="—"></label>
      `).join('')}</div>
    </fieldset>`).join('');

  function period(entry) {
    const from = formatLeaveDate(entry.start_date);
    return entry.end_date === entry.start_date ? from : `${from} – ${formatLeaveDate(entry.end_date)}`;
  }

  function describeSplit(items) {
    const parts = items.map(item => {
      const name = /^(vacation|sick)$/i.test(item.name) ? item.name + ' Leave' : item.name;
      return `${item.days} ${item.days === 1 ? 'day' : 'days'} ${name}`;
    });
    return new Intl.ListFormat('en', { type: 'conjunction' }).format(parts);
  }

  function units(value) {
    return value == null ? null : Math.round(Number(value) * 1000);
  }

  function days(value) {
    return value == null ? '' : (value / 1000).toFixed(3);
  }

  function renderAmounts(entry, type, balance) {
    const earned = units(entry[type + '_earned']);
    const paid = units(entry[type + '_paid']);
    const unpaid = units(entry[type + '_unpaid']);
    const changed = earned !== null || paid !== null;
    balance.earned += earned ?? 0;
    balance.paid += paid ?? 0;
    let displayed = null;
    let review = false;
    if (entry.source_row) {
      displayed = units(entry[type + '_balance']);
      review = Boolean(Number(entry[type + '_error']));
      if (review || displayed !== null) {
        balance.review = review;
        balance.total = displayed;
      }
    } else if (changed) {
      review = balance.review;
      if (!review) {
        balance.total = (balance.total ?? 0) + (earned ?? 0) - (paid ?? 0);
        displayed = balance.total;
      }
    }
    return [earned, paid, unpaid].map(value => `<td>${days(value)}</td>`).join('')
      + (review ? '<td class="card-error">Review</td>' : `<td>${days(displayed)}</td>`);
  }

  function message(text) {
    rows.innerHTML = `<tr><td class="card-message" colspan="11">${escapeHTML(text)}</td></tr>`;
  }

  function annualUsage(year, exclude, records = entries) {
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const usage = new Map(assignedTypes.map(type => [type.name, 0]));
    const names = new Map(assignedTypes.map(type => [Number(type.leave_type_id), type.name]));
    let lastEnd = '';
    let overlap = false;

    for (const entry of records) {
      if (entry === exclude || entry.end_date < from || entry.start_date > to || entry.particulars === choices[0]) continue;
      const startDate = entry.start_date < from ? from : entry.start_date;
      const endDate = entry.end_date > to ? to : entry.end_date;
      const count = weekdayCount(startDate, endDate);
      if (!count) continue;
      if (startDate <= lastEnd && weekdayCount(startDate, lastEnd < endDate ? lastEnd : endDate)) overlap = true;
      if (endDate > lastEnd) lastEnd = endDate;

      const skip = entry.start_date < from ? weekdayCount(entry.start_date, `${year - 1}-12-31`) : 0;
      const parts = entry.allocations || [{ name: entry.leave_type || entry.particulars, days: skip + count }];
      let offset = 0;
      for (const part of parts) {
        const next = offset + Number(part.days);
        const used = Math.max(0, Math.min(next, skip + count) - Math.max(offset, skip));
        const name = part.leave_type_id ? names.get(Number(part.leave_type_id)) : part.name;
        if (usage.has(name)) usage.set(name, usage.get(name) + used);
        offset = next;
      }
    }

    return { usage, overlap };
  }

  function renderAllowances() {
    const year = Number(allowanceYear.value);
    document.getElementById('allowance-print-year').textContent = year;
    const { usage, overlap } = annualUsage(year);
    allowanceList.innerHTML = assignedTypes.map(type => {
      const left = Number(type.days_allowed) - usage.get(type.name);
      const count = Math.abs(left);
      const unit = count === 1 ? 'day' : 'days';
      return `<div class="allowance-card">
        <dt>${escapeHTML(type.name)}</dt>
        <dd${left < 0 ? ' class="over-limit"' : ''}><strong>${count}</strong> ${unit} ${left < 0 ? 'over' : 'left'}</dd>
      </div>`;
    }).join('');
    const notes = [];
    if (overlap) notes.push('Overlapping entries count separately.');
    if (importedYears.has(String(year))) notes.push('Imported Excel history is excluded because the leave types are unassigned.');
    document.getElementById('allowance-note').textContent = assignedTypes.length
      ? notes.join(' ') : 'No leave types assigned to this employee.';
  }

  function setupAllowances(history, preferredYear) {
    const currentYear = new Date().getFullYear();
    importedYears.clear();
    for (const row of history) importedYears.add(String(row.card_year));
    const years = new Set([currentYear, ...Array.from(importedYears, Number)]);
    for (const entry of entries) {
      const last = Number(entry.end_date.slice(0, 4));
      for (let year = Number(entry.start_date.slice(0, 4)); year <= last; year++) years.add(year);
    }
    allowanceYear.replaceChildren(...[...years].sort((a, b) => b - a).map(year => new Option(year, year)));
    allowanceYear.value = String(years.has(Number(preferredYear)) ? preferredYear : currentYear);
    renderAllowances();
    allowances.hidden = false;
  }

  allowanceYear.addEventListener('change', renderAllowances);

  function render(leaves, saved, history, preferredYear) {
    const linkedEntries = new Map(saved.filter(item => item.leave_id).map(item => [Number(item.leave_id), item]));
    entries = saved.filter(item => !item.leave_id);
    for (const leave of leaves) {
      entries.push({
        ...linkedEntries.get(Number(leave.id)),
        leave_id: leave.id,
        leave_type: leave.leave_type,
        start_date: leave.start_date,
        end_date: leave.end_date,
        particulars: formatLeaveType(leave.leave_type),
        remarks: leave.reason
      });
    }
    entries.sort((a, b) => a.start_date.localeCompare(b.start_date)
      || Number(a.leave_id || 0) - Number(b.leave_id || 0) || a.id - b.id);

    setupAllowances(history, preferredYear);
    help.textContent = history.length
      ? 'Excel history is read-only. Click a new entry under Particulars to edit or delete it.'
      : 'Click an entry under Particulars to edit or delete it.';
    const errors = history.reduce((n, item) => n + Number(item.vacation_error) + Number(item.sick_error), 0);
    if (errors) {
      warning.hidden = false;
      warning.textContent = `${errors} Excel balance ${errors === 1 ? 'cell is' : 'cells are'} marked “Review”. An unresolved closing balance makes that total unavailable.`;
    }
    const balances = categories.map(() => ({ earned: 0, paid: 0, total: null, review: false }));
    const years = new Set();
    let year;
    rows.innerHTML = [...history, ...entries].map((entry, index) => {
      const imported = Boolean(entry.source_row);
      const nextYear = imported ? String(entry.card_year) : entry.start_date.slice(0, 4);
      const yearId = years.has(nextYear) ? '' : `id="card-year-${escapeHTML(nextYear)}"`;
      const divider = year === nextYear ? '' : `<tr ${yearId}><th colspan="11">${escapeHTML(nextYear)}</th></tr>`;
      years.add(nextYear);
      year = nextYear;
      const description = entry.allocations ? describeSplit(entry.allocations) : entry.particulars;
      const particulars = imported ? escapeHTML(entry.particulars) : `
        <button type="button" data-card-index="${index - history.length}" aria-haspopup="dialog"
          title="Edit card entry">${escapeHTML(description)}</button>`;
      return `${divider}<tr ${imported ? `title="Excel row ${Number(entry.source_row)}"` : ''}>
        <td>${imported ? escapeHTML(entry.period_label) : period(entry)}</td>
        <td>${particulars}</td>
        ${categories.map((type, i) => renderAmounts(entry, type, balances[i])).join('')}
        <td>${escapeHTML(entry.remarks)}</td>
      </tr>`;
    }).join('');

    savedBalances = balances;
    if (!entries.length && !history.length) message('No leave recorded for this employee.');
    yearSelect.replaceChildren(new Option('Jump to year', ''));
    for (const value of years) yearSelect.add(new Option(value, value));
    yearSelect.hidden = years.size < 2;
    if (balances.every(b => b.total === null && !b.review)) return;
    const combined = balances.reduce((sum, b) => sum + (b.total ?? 0), 0);
    const combinedLabel = balances.some(b => b.review) ? 'Review' : 'Combined ' + days(combined);
    function summaryValue(b, key) {
      if (key === 'total' && b.review) return 'Review';
      return b.total === null && !b.review ? '—' : days(b[key]);
    }
    totals.innerHTML = [['Total leave credits earned', 'earned'], ['Total leave applied', 'paid'], ['Total leave balance', 'total']]
      .map(([label, key]) => `<tr><th scope="row" colspan="2">${label}</th>
        ${balances.map(b => `<td colspan="4">${summaryValue(b, key)}</td>`).join('')}
        <td>${key === 'total' ? combinedLabel : ''}</td></tr>`).join('');
  }

  yearSelect.addEventListener('change', () => {
    const section = document.getElementById('card-year-' + yearSelect.value);
    if (section) {
      grid.scrollTop += section.getBoundingClientRect().top - grid.querySelector('thead').getBoundingClientRect().bottom;
      allowanceYear.value = yearSelect.value;
      renderAllowances();
    }
    yearSelect.value = '';
  });

  async function load(selected, preferredYear = employee?.id === selected?.id ? allowanceYear.value : null) {
    const current = ++request;
    employee = selected;
    entries = [];
    grid.scrollTo(0, 0);
    warning.hidden = yearSelect.hidden = allowances.hidden = true;
    help.textContent = 'Click an entry under Particulars to add or edit days.';
    add.disabled = print.disabled = true;
    totals.replaceChildren();
    rows.replaceChildren();
    document.getElementById('card-name').textContent = selected?.full_name || '';
    document.getElementById('card-hired').textContent = selected?.date_hired ? formatLeaveDate(selected.date_hired) : '—';
    document.getElementById('card-office').textContent = selected?.department || '—';
    if (!selected) return;
    message('Loading leave card…');
    try {
      const id = Number(selected.id);
      const [history, card] = await Promise.all([
        api(`/leaves?employee_id=${id}`),
        api(`/leave-card?employee_id=${id}`)
      ]);
      if (current !== request) return;
      choices = card.particulars;
      assignedTypes = card.leave_types;
      defaultCredit = card.default_credit;
      render(history.leaves || [], card.entries || [], card.history || [], preferredYear);
      add.disabled = print.disabled = false;
    } catch (err) {
      if (current === request) message(err.message);
    }
  }

  const splits = document.getElementById('card-splits');
  const addType = document.getElementById('add-card-type');
  const weekdayLabel = document.getElementById('card-weekdays');
  const start = form.elements.namedItem('start_date');
  const end = form.elements.namedItem('end_date');
  let allocations;
  let nextType;

  function weekdayCount(from, to) {
    if (!from) return 0;
    const first = Date.parse(from);
    const last = to ? Date.parse(to) : first;
    const length = Math.floor((last - first) / 86400000) + 1;
    if (length <= 0) return 0;
    let count = Math.floor(length / 7) * 5;
    const weekday = new Date(first).getUTCDay();
    for (let i = 0; i < length % 7; i++) {
      const day = (weekday + i) % 7;
      if (day !== 0 && day !== 6) count++;
    }
    return count;
  }

  function addSplit(name, count) {
    const row = document.createElement('div');
    row.className = 'card-split';
    row.innerHTML = `
      <select required aria-label="Additional leave type"></select>
      <label><input type="number" min="1" step="1" aria-label="Allocated days"> days</label>
      <button type="button" aria-label="Remove leave type">&times;</button>`;
    const select = row.querySelector('select');
    for (const type of assignedTypes) select.add(new Option(type.name, type.name));
    if (![...select.options].some(option => option.value === name)) select.add(new Option(name, name));
    select.value = name;
    row.querySelector('input').value = count;
    row.querySelector('button').addEventListener('click', () => {
      row.remove();
      applyParticulars(true);
    });
    splits.append(row);
  }

  function splitYear(offset) {
    if (!start.value) return Number(allowanceYear.value);
    let year = Number(start.value.slice(0, 4));
    const last = Number((end.value || start.value).slice(0, 4));
    while (year < last && weekdayCount(start.value, `${year}-12-31`) <= offset) year++;
    return year;
  }

  const availableByYear = new Map();
  function available(year) {
    if (!availableByYear.has(year)) {
      const { usage } = annualUsage(year, originalEntry);
      availableByYear.set(year, new Map(assignedTypes.map(type =>
        [type.name, Math.max(0, Number(type.days_allowed) - usage.get(type.name))])));
    }
    return availableByYear.get(year);
  }

  function dayLimitProblem(entry) {
    const last = Number(entry.end_date.slice(0, 4));
    for (let year = Number(entry.start_date.slice(0, 4)); year <= last; year++) {
      const { usage } = annualUsage(year, null, [entry]);
      const remaining = available(year);
      for (const [name, count] of usage) {
        const left = remaining.get(name);
        if (count > left) {
          return `${name} has ${left} ${left === 1 ? 'day' : 'days'} left in ${year}. You requested ${count}.`;
        }
      }
    }
    return '';
  }

  function updateTypeOptions(lines, names, total) {
    let offset = 0;
    let problem = '';
    const lastDay = Math.max(0, total - 1);
    const spansYears = splitYear(0) !== splitYear(lastDay);
    for (const row of lines) {
      const year = splitYear(Math.min(offset, lastDay));
      const daysLeft = available(year);
      const select = row.querySelector('select');
      for (const option of select.options) {
        const name = option.value;
        if (name === choices[0]) continue;
        const left = daysLeft.get(name);
        if (left !== undefined) {
          const unit = left === 1 ? 'day' : 'days';
          option.textContent = `${name} (${left} ${unit} left${spansYears ? ' in ' + year : ''})`;
        }
        option.disabled = left === 0 || (name !== select.value && names.includes(name));
        if (left === 0 && option.selected) problem = `${name} has no days left in ${year}. Choose another leave type or change the dates.`;
      }
      offset += Math.max(0, Number(row.querySelector('input').value));
    }
    const lastYear = available(splitYear(lastDay));
    nextType = assignedTypes.find(type => !names.includes(type.name) && lastYear.get(type.name) > 0);
    return problem;
  }

  let charges = new Map();
  let dayProblem = '';
  function previewBalances() {
    const validSelection = details.disabled ? !particulars.validity.customError : particulars.validity.valid;
    const isLeave = originalEntry.leave_id || (particulars.value !== choices[0] && start.value && validSelection);
    const invalidAmount = form.querySelector('#card-amounts input:invalid');
    const preview = isLeave && !invalidAmount;
    previewLabel.hidden = !preview;
    const problems = [];
    if (dayProblem) problems.push(dayProblem);
    if (invalidAmount) problems.push('Enter nonnegative amounts with up to three decimal places.');
    categories.forEach((type, index) => {
      const balance = savedBalances[index];
      const saved = balance.total ?? 0;
      const oldEarned = units(originalEntry[type + '_earned']) ?? 0;
      const oldPaid = units(originalEntry[type + '_paid']) ?? 0;
      const earned = units(form.elements.namedItem(type + '_earned').value);
      const paid = units(form.elements.namedItem(type + '_paid').value);
      const points = saved - oldEarned + oldPaid + earned;
      const remaining = preview ? points - paid : saved;
      const required = Math.max(charges.get(type) ?? 0, paid);
      const label = type === 'vacation' ? 'Vacation' : 'Sick';
      if (!invalidAmount && validSelection) {
        if (required > 0 && balance.review) {
          problems.push(`Review the imported ${label} balance before recording paid leave.`);
        } else if (required > 0 && required > points) {
          problems.push(`Insufficient ${label} points. Available ${days(points)}, required ${days(required)}.`);
        } else if (!balance.review && earned < oldEarned && points < paid) {
          problems.push(`This change would leave too few ${label} points for recorded leave.`);
        }
      }
      const display = document.getElementById(`entry-${type}-balance`);
      display.textContent = balance.review ? 'Needs review' : days(remaining);
      display.classList.toggle('needs-review', balance.review);
      display.classList.toggle('negative', !balance.review && remaining < 0);
    });
    limitMessage.textContent = problems.join(' ');
    limitMessage.hidden = !problems.length;
    save.disabled = submitting || !validSelection || problems.length > 0;
  }

  function applyParticulars(reset = false) {
    const credit = particulars.value === choices[0];
    const isLeave = !credit && !originalEntry.leave_id;
    if (!isLeave && splits.childElementCount > 1) splits.replaceChildren(splits.firstElementChild);
    const lines = [...splits.children];
    const names = lines.map(row => row.querySelector('select').value);
    const total = weekdayCount(start.value, end.value);
    end.min = start.value;
    const legacy = originalEntry.id && !originalEntry.allocations && names.length === 1
      && particulars.value === originalEntry.particulars && start.value === originalEntry.start_date
      && (end.value || start.value) === originalEntry.end_date;
    const calculate = isLeave && !legacy;
    weekdayLabel.textContent = isLeave && start.value ? `${total} weekday${total === 1 ? '' : 's'}` : '';
    let remaining = total;
    const previous = allocations;
    allocations = calculate ? [] : null;
    lines.forEach((row, index) => {
      const input = row.querySelector('input');
      input.parentElement.hidden = !calculate;
      input.disabled = !calculate;
      input.required = calculate;
      input.readOnly = index === lines.length - 1;
      if (!calculate) return;
      if (input.readOnly) input.value = Math.max(0, remaining);
      const count = Number(input.value);
      remaining -= count;
      allocations.push({ name: names[index], days: count });
    });

    const availabilityProblem = originalEntry.leave_id ? '' : updateTypeOptions(lines, names, total);
    addType.hidden = !isLeave || !nextType;
    const saved = originalEntry.allocations;
    const matchesSplit = split => allocations && split?.length === allocations.length
      && allocations.every((a, i) => a.name === split[i].name && a.days === split[i].days);
    const sameSplit = matchesSplit(saved);
    const draft = originalEntry.leave_id || legacy ? originalEntry : {
      start_date: start.value, end_date: end.value || start.value,
      particulars: particulars.value, allocations: sameSplit ? saved : allocations
    };
    const parts = draft.allocations || (originalEntry.leave_id || legacy
      ? [{ name: draft.leave_type || draft.particulars, days: total }] : []);
    const types = parts.map(part => part.deduct_from ? part : assignedTypes.find(type => type.name === part.name));
    let problem = '';
    if (calculate) {
      if (!start.value) problem = 'Choose the start date to count weekdays.';
      else if (end.value && end.value < start.value) problem = 'End date must be on or after the start date.';
      else if (!total) problem = 'This period has no weekdays. Saturdays and Sundays are excluded.';
      else if (remaining !== 0 || allocations.some(a => !Number.isInteger(a.days) || a.days < 1)) {
        problem = `Split ${total} weekdays between the selected types. Each needs at least one whole day.`;
      }
    }
    if (!problem && types.some(type => !type)) problem = 'Choose leave types currently assigned to this employee.';
    charges = new Map();
    if (!problem) {
      types.forEach((type, i) => {
        const target = type.deduct_from;
        if (categories.includes(target)) {
          charges.set(target, (charges.get(target) || 0) + units(type.points) * parts[i].days);
        }
      });
    }
    const restore = originalEntry.leave_id || legacy || sameSplit
      || (credit && originalEntry.particulars === choices[0]);
    for (const input of form.querySelectorAll('#card-amounts input')) {
      input.readOnly = Boolean((isLeave || originalEntry.leave_id) && input.name.endsWith('_earned'));
      if (reset) input.value = restore ? originalEntry[input.name] ?? '' : '';
    }
    if (isLeave && (reset || !matchesSplit(previous))) {
      for (const type of categories) {
        const paid = form.elements.namedItem(type + '_paid');
        if (restore) paid.value = originalEntry[paid.name] ?? '';
        else if (charges.size || problem) paid.value = days(charges.get(type));
      }
    }

    problem ||= availabilityProblem;
    dayProblem = !problem && parts.length ? dayLimitProblem(draft) : '';
    particulars.setCustomValidity(problem);
    amountHelp.classList.toggle('invalid', Boolean(problem));
    if (problem) {
      amountHelp.textContent = problem;
    } else if (credit && !originalEntry.leave_id) {
      if (reset && !restore) {
        for (const type of categories) form.elements.namedItem(type + '_earned').value = defaultCredit;
      }
      amountHelp.textContent = 'Earned points add to both leave balances. Adjust the credits if needed.';
    } else if (calculate) {
      const summary = [...charges].map(([type, value]) =>
        `${days(value)} from ${type === 'vacation' ? 'Vacation' : 'Sick'} Leave`);
      const hint = lines.length > 1 ? ' The last type gets the remaining weekdays.' : '';
      const estimate = summary.length ? 'Weekday estimate of ' + summary.join(' and ') + '. ' : '';
      amountHelp.textContent = estimate + (summary.length
        ? 'The balance must cover the estimate and any higher With pay amount.'
        : 'Only With pay reduces the balance.') + hint;
    } else {
      amountHelp.textContent = 'Only paid absences reduce the balance. Saved amounts are kept when you edit remarks.';
    }
    previewBalances();
  }

  document.getElementById('card-amounts').addEventListener('input', previewBalances);
  addType.addEventListener('click', () => {
    if (!nextType) return;
    const previous = splits.lastElementChild.querySelector('input');
    previous.value = Math.max(1, Number(previous.value) - 1);
    addSplit(nextType.name, 1);
    applyParticulars(true);
    previous.select();
    previous.focus();
  });
  splits.addEventListener('change', event => {
    if (event.target.matches('select')) applyParticulars(true);
  });
  details.addEventListener('input', event => {
    if (event.target.matches('input[type="date"], input[type="number"]')) applyParticulars();
  });

  function openEditor(entry = {}) {
    form.reset();
    originalEntry = entry;
    availableByYear.clear();
    editing = { employee_id: Number(employee.id), id: entry.id, leave_id: entry.leave_id };
    remove.hidden = user?.role !== 'admin' || !(entry.id || entry.leave_id);
    details.hidden = details.disabled = Boolean(entry.leave_id);
    linked.hidden = !entry.leave_id;
    linked.textContent = entry.leave_id ? `${period(entry)} · ${entry.particulars}` : '';
    document.getElementById('card-dialog-title').textContent = entry.start_date ? 'Edit card entry' : 'Add card entry';
    document.getElementById('card-entry-employee').textContent = `${employee.full_name} (${employee.employee_no})`;
    splits.replaceChildren(splits.firstElementChild);
    for (const input of details.querySelectorAll('input[name]')) input.value = entry[input.name] ?? '';
    if (!entry.leave_id) {
      particulars.replaceChildren(...choices.map(name => new Option(name, name)));
      if (entry.id) {
        if (!choices.includes(entry.particulars)) particulars.add(new Option(entry.particulars, entry.particulars));
        particulars.value = entry.particulars;
        if (entry.allocations) {
          splits.querySelector('input').value = entry.allocations[0].days;
          for (const item of entry.allocations.slice(1)) addSplit(item.name, item.days);
        }
      }
    }
    applyParticulars(true);
    error.hidden = true;
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  add.addEventListener('click', () => openEditor());
  print.addEventListener('click', () => window.print());
  rows.addEventListener('click', event => {
    const button = event.target.closest('[data-card-index]');
    if (button) openEditor(entries[Number(button.dataset.cardIndex)]);
  });
  const cancel = document.getElementById('cancel-card-entry');
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {
    if (submitting) event.preventDefault();
  });
  async function submitEntry(method, payload) {
    if (submitting || (method !== 'DELETE' && save.disabled)) return;
    submitting = true;
    save.disabled = cancel.disabled = remove.disabled = true;
    error.hidden = true;
    try {
      await api('/leave-card', { method, body: JSON.stringify(payload) });
      dialog.close();
      if (Number(employee?.id) === payload.employee_id) await load(employee, payload.start_date?.slice(0, 4));
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      error.scrollIntoView({ block: 'nearest' });
    } finally {
      submitting = cancel.disabled = remove.disabled = false;
      if (dialog.open) previewBalances();
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const payload = { ...editing, ...Object.fromEntries(new FormData(form)) };
    if (allocations) payload.allocations = allocations;
    submitEntry(payload.id ? 'PATCH' : 'POST', payload);
  });
  remove.addEventListener('click', () => {
    const entry = originalEntry;
    if (remove.hidden || remove.disabled) return;
    const description = entry.allocations ? describeSplit(entry.allocations) : entry.particulars;
    const message = `Delete this record for ${employee.full_name} (${employee.employee_no})?\n\n${description}\n${period(entry)}\n\nThis deletes the entire record and recalculates balances. This cannot be undone.`;
    if (window.confirm(message)) submitEntry('DELETE', editing);
  });

  return { load };
})();
