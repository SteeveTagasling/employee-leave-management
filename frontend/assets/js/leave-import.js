function setupLeaveImport(refreshEmployees) {
  const button = document.getElementById('import-leave-card');
  const file = document.getElementById('leave-card-file');
  const status = document.getElementById('leave-import-result');
  button.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const workbook = file.files[0];
    if (!workbook || button.disabled) return;
    file.value = '';
    button.disabled = true;
    status.hidden = false;
    status.textContent = 'Importing employees, leave records and balances…';
    try {
      const body = new FormData();
      body.append('workbook', workbook);
      const {
        added, existing, names_updated, skipped, first_id,
        history_added, history_updated, history_existing, balance_errors, balances_updated
      } = await api('/import-leave-cards', { method: 'POST', body });
      status.textContent = `Employee records · ${added} added · ${existing} already on file · ${skipped.length} skipped`;
      if (names_updated) status.textContent += ` · ${names_updated} ${names_updated === 1 ? 'name' : 'names'} capitalized`;
      const history = document.createElement('p');
      history.textContent = `Leave records · ${history_added} added · ${history_updated} updated · ${history_existing} unchanged or repeated`;
      if (balances_updated) history.textContent += ` · ${balances_updated} ${balances_updated === 1 ? 'balance' : 'balances'} updated`;
      status.append(history);
      if (balance_errors) {
        const warning = document.createElement('p');
        warning.className = 'text-amber-900';
        warning.textContent = `${balance_errors} Excel balance ${balance_errors === 1 ? 'cell needs' : 'cells need'} review. Check the affected cards.`;
        status.append(warning);
      }
      if (skipped.length) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.className = 'mt-1 cursor-pointer font-medium text-amber-900';
        summary.textContent = 'Review skipped worksheets';
        details.append(summary);
        for (const reason of skipped) {
          const line = document.createElement('p');
          line.textContent = reason;
          details.append(line);
        }
        status.append(details);
      }
      if (first_id) await refreshEmployees(first_id);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}
