async function loadProfile() {
  try {
    const result = await api('/me');
    const profile = result.user;

    document.getElementById('profile-name').textContent = profile.full_name;
    document.getElementById('profile-employee-number').textContent = profile.employee_no || '—';
    document.getElementById('profile-role').textContent = profile.role;
  } catch (error) {
    showPageError(error.message);
  }
}

loadProfile();
