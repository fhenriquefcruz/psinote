const STORAGE_KEY = 'psinote:deep-link';

// Aceita somente caminhos internos do app; nunca uma URL externa.
export const isInternalPath = (path, base) =>
  typeof path === 'string'
  && path.startsWith(base)
  && !path.startsWith('//')
  && !path.includes('\\');

/**
 * @param {string} base
 * @param {{ storage: Pick<Storage, 'getItem' | 'removeItem'>, history: Pick<History, 'replaceState'> }} [environment]
 */
export const restoreDeepLink = (
  base,
  { storage, history } = {
    storage: window.sessionStorage,
    history: window.history
  }
) => {
  try {
    const path = storage.getItem(STORAGE_KEY);
    if (!path) return false;
    storage.removeItem(STORAGE_KEY);
    if (!isInternalPath(path, base)) return false;
    history.replaceState(null, '', path);
    return true;
  } catch {
    return false;
  }
};
