export function subscribeNew(route, callback) {
  const consume = () => {
    let action;
    try { action = JSON.parse(sessionStorage.getItem('vh:new-action') || 'null'); } catch {}
    if (action?.route !== route) return;
    sessionStorage.removeItem('vh:new-action');
    callback({ detail: action });
  };
  window.addEventListener('vh:new', consume);
  consume();
  return () => window.removeEventListener('vh:new', consume);
}

export function captureHashTarget() {
  const [route, encodedId] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (!encodedId || !['entries', 'repos'].includes(route)) return;
  try {
    sessionStorage.setItem(route === 'entries' ? 'vh:focus-entry' : 'vh:focus-repo', decodeURIComponent(encodedId));
    window.dispatchEvent(new Event('vh:focus'));
  } catch {}
}

export function subscribeFocus(key, callback) {
  const consume = () => {
    const id = sessionStorage.getItem(key);
    if (!id) return;
    sessionStorage.removeItem(key);
    callback(id);
  };
  window.addEventListener('vh:focus', consume);
  consume();
  return () => window.removeEventListener('vh:focus', consume);
}

export function openAttentionItem(item) {
  if (item.route === 'entries') sessionStorage.setItem('vh:focus-entry', item.recordId);
  if (item.route === 'repos') sessionStorage.setItem('vh:focus-repo', item.recordId);
  if (item.route === 'admin') {
    sessionStorage.setItem('vh:admin-tab', item.tab || 'sources');
    sessionStorage.setItem('vh:focus-admin', item.recordId);
  }
  window.location.hash = `#${item.route}`;
}
