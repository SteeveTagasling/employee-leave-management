let managedLeaveTypes = [];

const leaveTypesList = document.getElementById('leave-types-list');
const leaveTypeCount = document.getElementById('leave-type-count');
const leaveTypesModal = document.getElementById('leave-types-modal');
const leaveTypeModal = document.getElementById('leave-type-modal');
const leaveTypeForm = document.getElementById('leave-type-form');
const leaveTypeFormError = document.getElementById('leave-type-form-error');
const saveLeaveTypeButton = document.getElementById('save-leave-type');
const addLeaveTypeButton = document.getElementById('add-leave-type-button');
const showLeaveTypesButton = document.getElementById('show-leave-types-button');
const deductionSelect = document.getElementById('leave-type-deduction');
let editingLeaveTypeId = null;

function renderLeaveTypes() {
  leaveTypeCount.textContent = `${managedLeaveTypes.length} leave type${managedLeaveTypes.length === 1 ? '' : 's'}`;

  if (managedLeaveTypes.length === 0) {
    leaveTypesList.innerHTML = `
      <tr><td colspan="5" class="py-5 text-center text-sm text-slate-400">No leave types found.</td></tr>`;
    return;
  }

  leaveTypesList.innerHTML = managedLeaveTypes.map(leaveType => {
    const active = Number(leaveType.is_active) === 1 || leaveType.is_active === true;
    const statusClass = statusBadgeClass(active ? 'active' : 'inactive');
    const points = Number(leaveType.points || 0).toFixed(2);

    return `
      <tr>
        <td class="font-medium text-slate-800">${escapeHTML(leaveType.name)}</td>
        <td><span class="${statusClass}">${active ? 'Active' : 'Inactive'}</span></td>
        <td>${points}</td>
        <td>${leaveType.deduct_from === 'vacation' ? 'Vacation Leave' : leaveType.deduct_from === 'sick' ? 'Sick Leave' : 'None'}</td>
        <td>
          <div class="flex items-center justify-center gap-1">
            <button type="button" data-update-leave-type="${Number(leaveType.id)}" class="inline-flex items-center bg-orange-500 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-orange-600">
              <svg class="mr-1 h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
              </svg>
              <span>Update</span>
            </button>
            <button type="button" data-remove-leave-type="${Number(leaveType.id)}" class="inline-flex items-center bg-red-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-red-700">
              <svg class="mr-1 h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M8 6V4h8v2" />
                <path d="m19 6-1 14H6L5 6" />
                <path d="M10 11v5M14 11v5" />
              </svg>
              <span>Remove</span>
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function notifyLeaveTypesUpdated() {
  document.dispatchEvent(new CustomEvent('leave-types-updated', { detail: managedLeaveTypes }));
}

function openLeaveTypesModal() {
  leaveTypesModal.classList.remove('hidden');
  leaveTypesModal.classList.add('flex');
  showLeaveTypesButton.setAttribute('aria-expanded', 'true');
  document.getElementById('close-leave-types-modal').focus();
}

function closeLeaveTypesModal() {
  leaveTypesModal.classList.add('hidden');
  leaveTypesModal.classList.remove('flex');
  showLeaveTypesButton.setAttribute('aria-expanded', 'false');
  showLeaveTypesButton.focus();
}

function setLeaveTypeModalMode(leaveType = null) {
  editingLeaveTypeId = leaveType ? Number(leaveType.id) : null;
  const isEditing = editingLeaveTypeId !== null;
  document.getElementById('leave-type-modal-title').textContent = isEditing ? 'Update Leave Type' : 'Add Leave Type';
  document.getElementById('leave-type-modal-description').textContent = isEditing
    ? 'Update the name, points or balance to deduct from.'
    : 'Add a type for administrators to select.';
  saveLeaveTypeButton.textContent = isEditing ? 'Save changes' : 'Save type';

  if (leaveType) {
    document.getElementById('leave-type-name').value = leaveType.name;
    document.getElementById('leave-type-points').value = Number(leaveType.points || 0).toFixed(2);
    deductionSelect.value = leaveType.deduct_from;
  }
}

function openLeaveTypeModal(leaveType = null) {
  leaveTypeForm.reset();
  leaveTypeFormError.classList.add('hidden');
  setLeaveTypeModalMode(leaveType);
  leaveTypeModal.classList.remove('hidden');
  leaveTypeModal.classList.add('flex');
  document.getElementById('leave-type-name').focus();
}

function closeLeaveTypeModal() {
  leaveTypeModal.classList.add('hidden');
  leaveTypeModal.classList.remove('flex');
  leaveTypeForm.reset();
  setLeaveTypeModalMode();
  addLeaveTypeButton.focus();
}

showLeaveTypesButton.addEventListener('click', openLeaveTypesModal);
document.getElementById('close-leave-types-modal').addEventListener('click', closeLeaveTypesModal);
addLeaveTypeButton.addEventListener('click', () => openLeaveTypeModal());
document.getElementById('close-leave-type-modal').addEventListener('click', closeLeaveTypeModal);
document.getElementById('cancel-leave-type-form').addEventListener('click', closeLeaveTypeModal);

leaveTypesList.addEventListener('click', async event => {
  const updateButton = event.target.closest('[data-update-leave-type]');
  if (updateButton) {
    const leaveType = managedLeaveTypes.find(type => Number(type.id) === Number(updateButton.dataset.updateLeaveType));
    if (leaveType) openLeaveTypeModal(leaveType);
    return;
  }

  const button = event.target.closest('[data-remove-leave-type]');
  if (!button) return;

  const leaveType = managedLeaveTypes.find(type => Number(type.id) === Number(button.dataset.removeLeaveType));
  if (!leaveType || !window.confirm(`Remove ${leaveType.name}? Existing recorded leaves will remain visible in the All tab.`)) return;

  button.disabled = true;
  button.textContent = 'Removing…';

  try {
    await api('/leave-types', {
      method: 'DELETE',
      body: JSON.stringify({ id: Number(leaveType.id) })
    });

    managedLeaveTypes = managedLeaveTypes.filter(type => Number(type.id) !== Number(leaveType.id));
    renderLeaveTypes();
    notifyLeaveTypesUpdated();
  } catch (error) {
    renderLeaveTypes();
    showPageError(error.message);
  }
});

leaveTypesModal.addEventListener('click', event => {
  if (event.target === leaveTypesModal) {
    closeLeaveTypesModal();
  }
});

leaveTypeModal.addEventListener('click', event => {
  if (event.target === leaveTypeModal) {
    closeLeaveTypeModal();
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') {
    return;
  }

  if (!leaveTypeModal.classList.contains('hidden')) {
    closeLeaveTypeModal();
  } else if (!leaveTypesModal.classList.contains('hidden')) {
    closeLeaveTypesModal();
  }
});

leaveTypeForm.addEventListener('submit', async event => {
  event.preventDefault();

  const formData = new FormData(leaveTypeForm);
  const leaveTypeData = Object.fromEntries(formData.entries());
  const isEditing = editingLeaveTypeId !== null;
  if (isEditing) leaveTypeData.id = editingLeaveTypeId;
  leaveTypeFormError.classList.add('hidden');
  saveLeaveTypeButton.disabled = true;
  saveLeaveTypeButton.textContent = 'Saving…';

  try {
    const result = await api('/leave-types', {
      method: isEditing ? 'PATCH' : 'POST',
      body: JSON.stringify(leaveTypeData)
    });

    if (isEditing) {
      managedLeaveTypes = managedLeaveTypes.map(type => (
        Number(type.id) === Number(result.leave_type.id) ? result.leave_type : type
      ));
    } else {
      managedLeaveTypes.push(result.leave_type);
    }

    managedLeaveTypes.sort((first, second) => first.name.localeCompare(second.name));
    renderLeaveTypes();
    notifyLeaveTypesUpdated();
    closeLeaveTypeModal();
  } catch (error) {
    leaveTypeFormError.textContent = error.message;
    leaveTypeFormError.classList.remove('hidden');
  } finally {
    saveLeaveTypeButton.disabled = false;
    saveLeaveTypeButton.textContent = editingLeaveTypeId === null ? 'Save type' : 'Save changes';
  }
});

api('/leave-types')
  .then(data => {
    managedLeaveTypes = data.leave_types || [];
    renderLeaveTypes();
    notifyLeaveTypesUpdated();
  })
  .catch(error => {
    leaveTypesList.innerHTML = `
      <tr><td colspan="5" class="py-5 text-center text-sm text-red-600">Could not load leave types.</td></tr>`;
    leaveTypeCount.textContent = 'Leave types unavailable';
    showPageError(error.message);
  });
