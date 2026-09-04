
  // Display settings state + persistence
  const TWEAK_KEYS = ['accent','density','feed','theme'];
  const TWEAK_DEFAULTS = { accent: 'green', density: 'standard', feed: 'on', theme: 'light' };
  const state = { ...TWEAK_DEFAULTS };

  // Load from localStorage
  try {
    const saved = JSON.parse(localStorage.getItem('vh:tweaks') || '{}');
    for (const k of TWEAK_KEYS) if (saved[k]) state[k] = saved[k];
  } catch {}

  function applyTweaks() {
    document.documentElement.setAttribute('data-accent', state.accent);
    document.documentElement.setAttribute('data-density', state.density);
    document.documentElement.setAttribute('data-feed', state.feed);
    if (state.theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    document.querySelectorAll('.tw-opts').forEach(grp => {
      const k = grp.getAttribute('data-tw');
      grp.querySelectorAll('.tw-opt').forEach(o => {
        o.setAttribute('aria-pressed', o.getAttribute('data-v') === state[k] ? 'true' : 'false');
      });
    });
    localStorage.setItem('vh:tweaks', JSON.stringify(state));
  }
  applyTweaks();

  document.querySelectorAll('.tw-opts').forEach(grp => {
    const k = grp.getAttribute('data-tw');
    grp.addEventListener('click', e => {
      const o = e.target.closest('.tw-opt'); if (!o) return;
      state[k] = o.getAttribute('data-v');
      applyTweaks();
    });
  });

  const tweaksEl = document.getElementById('tweaks');
  const toggleEl = document.getElementById('tw-toggle');
  let settingsReturnFocus = null;
  function openTweaks(open) {
    if (open) settingsReturnFocus = document.activeElement;
    tweaksEl.setAttribute('data-open', open ? 'true' : 'false');
    tweaksEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    toggleEl.style.display = open ? 'none' : 'grid';
    if (open) document.getElementById('tw-close').focus();
    else if (settingsReturnFocus?.isConnected) settingsReturnFocus.focus();
  }
  toggleEl.addEventListener('click', () => openTweaks(true));
  document.getElementById('tw-close').addEventListener('click', () => openTweaks(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') openTweaks(false);
  });

  /* Expose a small display-settings API for the React side. The panel itself
   * is still driven by the inline script — this just lets the profile menu
   * (and future code) read current values and set them programmatically. */
  window.__vh_tweaks = {
    get: (k) => state[k],
    set: (k, v) => { state[k] = v; applyTweaks(); },
    open: () => openTweaks(true),
    close: () => openTweaks(false),
    keys: TWEAK_KEYS.slice(),
  };
