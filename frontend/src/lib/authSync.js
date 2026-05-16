const API_BASE = process.env.REACT_APP_API_BASE || '';

export function getToken() {
  return localStorage.getItem('token');
}

export function isLoggedIn() {
  return !!getToken();
}

export function notesFromServer(serverNotes) {
  if (!Array.isArray(serverNotes)) return [];

  return serverNotes
    .map((n) => {
      const raw = typeof n?.content === 'string' ? n.content : '';
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        // ignore
      }
      return null;
    })
    .filter(Boolean);
}

export function notesToServer(notes) {
  if (!Array.isArray(notes)) return [];
  return notes
    .map((n) => {
      const clientId = String(n?.id ?? '');
      if (!clientId) return null;
      return {
        clientId,
        content: JSON.stringify(n),
        updatedAt: n?.updatedAt || n?.createdAt || new Date().toISOString(),
      };
    })
    .filter(Boolean);
}

export async function login(username, password) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Login failed');
  return data;
}

export async function signup(username, password) {
  const res = await fetch(`${API_BASE}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Signup failed');
  return data;
}

export async function syncAll(notes) {
  const token = getToken();
  if (!token) throw new Error('Missing token');

  const res = await fetch(`${API_BASE}/api/sync-all`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ notes: notesToServer(notes) }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'Sync failed');
  }
}
