/**
 * The ticket of a game tab: it rides in the hash (never sent to a server), then stays in this tab
 * (under key) for a reload.
 */
export const readTicket = (key: string): string | null => {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('t');
  if (fromHash) {
    try { sessionStorage.setItem(key, fromHash); } catch { /* private mode: the hash only */ }
    history.replaceState(null, '', location.pathname);
    return fromHash;
  }
  try { return sessionStorage.getItem(key); } catch { return null; }
};
