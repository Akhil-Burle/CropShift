const STORAGE_KEY = 'cropshift_command_center_logs';
const listeners = new Set();

function safeParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch (_error) {
    return fallback;
  }
}

export function getCommandLogs() {
  if (typeof window === 'undefined') {
    return [];
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  const parsed = safeParse(raw || '[]', []);
  return Array.isArray(parsed) ? parsed : [];
}

export function addCommandLog(message, level = 'info', meta = {}) {
  if (typeof window === 'undefined') {
    return null;
  }

  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    level,
    message,
    meta,
    timestamp: new Date().toISOString(),
  };

  const next = [...getCommandLogs(), entry].slice(-250);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener(next));
  return entry;
}

export function clearCommandLogs() {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.removeItem(STORAGE_KEY);
  listeners.forEach((listener) => listener([]));
}

export function subscribeCommandLogs(listener) {
  listeners.add(listener);
  listener(getCommandLogs());
  return () => {
    listeners.delete(listener);
  };
}
