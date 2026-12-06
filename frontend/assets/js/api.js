// Override this in local development if the API uses another host or port.
// Example: localStorage.setItem('apiBase', 'http://10.0.2.2:8000')
const API_BASE = (localStorage.getItem('apiBase') || 'http://localhost:8000')
  .replace(/\/$/, '');

const session = {
  token() {
    return localStorage.getItem('leaveToken') || sessionStorage.getItem('leaveToken');
  },

  user() {
    try {
      const savedUser = localStorage.getItem('leaveUser')
        || sessionStorage.getItem('leaveUser')
        || 'null';
      return JSON.parse(savedUser);
    } catch {
      return null;
    }
  },

  save(token, user, remember = false) {
    this.clear();

    const storage = remember ? localStorage : sessionStorage;
    storage.setItem('leaveToken', token);
    storage.setItem('leaveUser', JSON.stringify(user));
  },

  clear() {
    localStorage.removeItem('leaveToken');
    localStorage.removeItem('leaveUser');
    sessionStorage.removeItem('leaveToken');
    sessionStorage.removeItem('leaveUser');
  }
};

async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (session.token()) {
    headers.Authorization = `Bearer ${session.token()}`;
  }

  let response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error(
      `Cannot reach the API at ${API_BASE}. Start the PHP server and check the API URL.`
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && session.token()) {
      session.clear();
    }

    throw new Error(data.error || `Request failed (${response.status}).`);
  }

  return data;
}

function escapeHTML(value) {
  const replacements = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };

  return String(value ?? '').replace(/[&<>"']/g, character => replacements[character]);
}

function statusBadgeClass(status) {
  const classes = {
    pending: 'rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold capitalize text-amber-700',
    approved: 'rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold capitalize text-emerald-700',
    rejected: 'rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold capitalize text-red-700',
    active: 'rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold capitalize text-emerald-700',
    inactive: 'rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold capitalize text-red-700'
  };

  return classes[status]
    || 'rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold capitalize text-slate-600';
}

function showPageError(message) {
  const errorMessage = document.getElementById('page-error');

  if (!errorMessage) {
    return;
  }

  errorMessage.textContent = message;
  errorMessage.classList.remove('hidden');
}
