const loginForm = document.getElementById('login-form');

if (session.token() && session.user()?.role === 'admin') {
  location.replace('./dashboard.html');
}

document.getElementById('toggle-password').addEventListener('click', event => {
  const passwordInput = document.getElementById('password');
  const isHidden = passwordInput.type === 'password';

  passwordInput.type = isHidden ? 'text' : 'password';
  event.currentTarget.textContent = isHidden ? 'Hide' : 'Show';
  event.currentTarget.setAttribute('aria-pressed', String(isHidden));
});

loginForm.addEventListener('submit', async event => {
  event.preventDefault();

  const loginButton = document.getElementById('login-button');
  const errorMessage = document.getElementById('login-error');
  const employeeNo = document.getElementById('employee-no').value.trim();
  const password = document.getElementById('password').value;

  errorMessage.classList.add('hidden');
  loginButton.disabled = true;
  loginButton.textContent = 'Signing in…';

  try {
    const result = await api('/login', {
      method: 'POST',
      body: JSON.stringify({ employee_no: employeeNo, password })
    });

    if (result.user.role !== 'admin') {
      session.clear();
      throw new Error('This portal is for administrator accounts.');
    }

    const rememberUser = document.getElementById('remember-me').checked;
    session.save(result.token, result.user, rememberUser);
    location.replace('./dashboard.html');
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.classList.remove('hidden');
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = 'Log in';
  }
});
