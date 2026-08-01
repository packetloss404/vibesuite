/* ------------------------------------------------------------------
 * App shell — sidebar + header + module router
 * ------------------------------------------------------------------ */

const ROUTES = new Set(['today', 'contests', 'entries', 'repos', 'admin']);

/* Which routes belong to which merged-in app. Used to filter the sidebar
 * and to auto-reroute when the current route is hidden by the current app.
 * `today` is in every list because it's a cross-app summary that always
 * makes sense to show — it doesn't belong to either app, it summarizes
 * both. */
const APP_MODULES = {
  vibehack:  { label: 'Vibehack',  routes: ['today', 'contests', 'entries', 'admin'], defaultRoute: 'contests' },
  vibetrack: { label: 'Vibetrack', routes: ['today', 'repos'],                          defaultRoute: 'repos' },
};

function normalizeRoute(value) {
  const route = String(value || '').replace(/^#\/?/, '');
  if (route === 'credits') return 'entries';
  if (route === 'discovery') return 'contests';
  if (route === 'sources') return 'admin';
  return ROUTES.has(route) ? route : 'today';
}

/* Routes that the current `app` mode is allowed to show. 'both' = all of them. */
function routesForApp(app) {
  if (app === 'both') return Array.from(ROUTES);
  return APP_MODULES[app]?.routes || Array.from(ROUTES);
}

function defaultRouteForApp(app) {
  if (app === 'both') return 'today';
  return APP_MODULES[app]?.defaultRoute || 'today';
}

/* Worker status — polled once, shared with everyone that needs it.
 * `useAgents()` is a hook consumed by Sidebar (footer pulse) and
 * AgentAdminPanel / AdminLogPanel (status table). Without this context
 * those panels were reading a window-level global that only updated
 * when the Sidebar happened to be mounted, so the Admin views showed
 * stale status between mutations. */
const AgentsContext = React.createContext([]);
function AgentsProvider({ children }) {
  const [agents, setAgents] = useState([]);
  useEffect(() => {
    let abort = false;
    const poll = async () => {
      try {
        const r = await fetch('/api/workers/status');
        const rows = await r.json();
        if (!abort) setAgents(Array.isArray(rows) ? rows : []);
      } catch {}
    };
    poll();
    const id = setInterval(poll, 8000);
    return () => { abort = true; clearInterval(id); };
  }, []);
  return React.createElement(AgentsContext.Provider, { value: agents }, children);
}
function useAgents() {
  return React.useContext(AgentsContext);
}

/* Expose on window so cross-file consumers (modules.jsx) can call it. */
Object.assign(window, { useAgents });

function AppSwitcher({ app, setApp }) {
  const opts = [
    { k: 'vibehack',  l: 'Vibehack' },
    { k: 'both',      l: 'Both' },
    { k: 'vibetrack', l: 'Vibetrack' },
  ];
  return (
    <div className="app-switcher" role="group" aria-label="Which app's modules to show">
      {opts.map((opt) => (
        <button
          key={opt.k}
          type="button"
          aria-pressed={app === opt.k ? 'true' : 'false'}
          title={opt.k === 'both' ? 'Show Vibehack + Vibetrack modules' : `Show only ${opt.l} modules`}
          onClick={() => setApp(opt.k)}
        >{opt.l}</button>
      ))}
    </div>
  );
}

function Sidebar({ route, go, app, setApp }) {
  /* Module list with an `app` tag so the switcher can hide what's not in scope.
   * `top: true` items are cross-cutting summaries that always show, above
   * the per-app sections. Order here is the order they appear in the sidebar. */
  const modules = [
    { k:'today',     l:'Today',        kbd:'G T', top: true },
    { k:'contests',  l:'Contests',     kbd:'G C', app:'vibehack' },
    { k:'entries',   l:'Submissions',  kbd:'G E', app:'vibehack' },
    { k:'admin',     l:'Admin',        kbd:'G A', app:'vibehack' },
    { k:'repos',     l:'Repos',        kbd:'G R', app:'vibetrack' },
  ];
  const topItems = modules.filter((m) => m.top);
  const visible = modules.filter((m) => !m.top && (app === 'both' || m.app === app));

  /* Group the visible app modules by app so the section headers stay meaningful
   * even in 'both' mode. In single-app modes there's only one group. */
  const groups = [];
  for (const m of visible) {
    const last = groups[groups.length - 1];
    if (last && last.app === m.app) last.items.push(m);
    else groups.push({ app: m.app, label: APP_MODULES[m.app].label, items: [m] });
  }

  const agents = useAgents();

  return (
    <aside className="sb">
      <div className="sb-brand">
        <div className="sb-logo">V</div>
        <div className="sb-wordmark">vibesuite<span className="dim">/cmd</span></div>
      </div>

      <AppSwitcher app={app} setApp={setApp} />

      <nav className="sb-nav" aria-label="Quick views">
        {topItems.map(m => (
          <button key={m.k} type="button" className="sb-item" aria-current={route===m.k ? 'page' : undefined} onClick={() => go(m.k)}>
            <span className="dot" />
            <span>{m.l}</span>
            <span className="k">{m.kbd}</span>
          </button>
        ))}
      </nav>

      {groups.map((group) => (
        <div key={group.app}>
          <div className="sb-section">{group.label}</div>
          <nav className="sb-nav" aria-label={`${group.label} modules`}>
            {group.items.map(m => (
              <button key={m.k} type="button" className="sb-item" aria-current={route===m.k ? 'page' : undefined} onClick={() => go(m.k)}>
                <span className="dot" />
                <span>{m.l}</span>
                <span className="k">{m.kbd}</span>
              </button>
            ))}
          </nav>
        </div>
      ))}

      <div className="sb-footer">
        <span className="pulse" />
        <span>{agents.some(a=>a.state==='error') ? 'admin needs attention' : 'all systems green'}</span>
        <span style={{marginLeft:'auto', color:'var(--fg-4)'}}>v0.3.1</span>
      </div>
    </aside>
  );
}

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const panelRef = useRef(null);
  const buttonRef = useRef(null);

  const load = async () => {
    try {
      const r = await fetch('/api/notifications?limit=30');
      const data = await r.json();
      setItems(Array.isArray(data?.items) ? data.items : []);
      setUnread(Number(data?.unread) || 0);
    } catch {}
  };

  useEffect(() => {
    if (!open) return;
    load();
    return () => {};
  }, [open]);

  /* Keep the unread badge fresh — poll every 20s, and refresh when the
   * page first mounts so the badge is correct on reload. */
  useEffect(() => {
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    const onPointer = (e) => { if (!panelRef.current?.contains(e.target) && e.target !== buttonRef.current) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const kindTone = (k) => ({
    worker_error: 'bad',
    submission_soon: 'warn',
    event_soon: 'info',
    event_new: 'ok',
  })[k] || '';

  const onOpen = (n) => {
    if (!n.read_at) {
      fetch(`/api/notifications/${n.id}/read`, { method: 'POST' }).then(load).catch(() => {});
    }
    if (n.link) {
      /* In-app link is a hash route like '#entries'. */
      if (n.link.startsWith('#')) {
        window.location.hash = n.link;
        setOpen(false);
      } else {
        window.open(n.link, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const markAll = () => fetch('/api/notifications/read-all', { method: 'POST' }).then(load).catch(() => {});

  /* Delete a single notification. Optimistic — drop it from local state
   * first, then fire the DELETE. The reload is a safety net in case the
   * server had a different view (e.g. another tab marked it read). */
  const removeOne = (id, event) => {
    event?.stopPropagation?.();
    setItems((prev) => prev.filter((n) => n.id !== id));
    setUnread((u) => Math.max(0, u - 1));
    fetch(`/api/notifications/${id}`, { method: 'DELETE' })
      .then(load)
      .catch(() => {});
  };

  return (
    <div style={{position:'relative'}}>
      <button
        ref={buttonRef}
        type="button"
        className="btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={unread ? `${unread} unread notification${unread === 1 ? '' : 's'}` : 'No notifications'}
        style={{ position: 'relative' }}
      >
        activity
        {unread > 0 && (
          <span style={{
            position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16,
            padding: '0 4px', borderRadius: 99, background: 'var(--bad)', color: 'var(--accent-fg)',
            fontFamily: 'var(--mono)', fontSize: 9.5, fontWeight: 600,
            display: 'grid', placeItems: 'center', border: '1px solid var(--bg)',
          }}>{unread > 99 ? '99+' : unread}</span>
        )}
      </button>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Notifications"
          onClick={(e) => e.stopPropagation()}
          style={{
            position:'absolute', right:0, top:'calc(100% + 6px)', zIndex:40,
            width:380, background:'var(--bg)', border:'1px solid var(--border-2)',
            borderRadius:8, boxShadow:'0 10px 30px -10px oklch(0% 0 0 / 0.12)',
            fontFamily:'var(--mono)', fontSize:11.5,
          }}
        >
          <div style={{padding:'10px 12px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center'}}>
            <b>Notifications</b>
            <span style={{flex:1}} />
            {items.some((n) => !n.read_at) && (
              <button type="button" className="dim" style={{fontSize:10.5, cursor:'pointer', border:0, background:'transparent', padding:'0 8px 0 0'}} onClick={markAll}>mark all read</button>
            )}
            <button type="button" className="dim" style={{fontSize:10.5, cursor:'pointer', border:0, background:'transparent', padding:0}} onClick={() => setOpen(false)}>close</button>
          </div>
          <div style={{maxHeight:360, overflow:'auto'}}>
            {items.length === 0 && <div style={{padding:14, color:'var(--fg-3)'}}>no notifications yet</div>}
            {items.map((n) => (
              <div
                key={n.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(n)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(n); } }}
                style={{
                  display:'grid', gridTemplateColumns:'1fr auto',
                  alignItems:'start', gap:8,
                  padding:'8px 12px', borderBottom:'1px solid var(--border)',
                  background: n.read_at ? 'transparent' : 'var(--bg-2)',
                  cursor:'pointer', fontFamily:'inherit', fontSize:'inherit', color:'inherit',
                }}
              >
                <div>
                  <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:2}}>
                    <span className={`chip ${kindTone(n.kind)}`} style={{padding:'1px 6px'}}>{n.kind.replace('_', ' ')}</span>
                    <span style={{fontWeight: n.read_at ? 400 : 600, color:'var(--fg)'}}>{n.title}</span>
                  </div>
                  {n.body && <div style={{color:'var(--fg-3)', fontSize:11, lineHeight:1.4}}>{n.body}</div>}
                  <div style={{color:'var(--fg-4)', fontSize:10.5, marginTop:2}}>{n.created_at}</div>
                </div>
                <button
                  type="button"
                  aria-label="Delete notification"
                  title="Delete notification"
                  onClick={(e) => removeOne(n.id, e)}
                  style={{
                    background:'transparent', border:0, padding:'0 4px',
                    color:'var(--fg-4)', cursor:'pointer', fontSize:14, lineHeight:1,
                  }}
                >×</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  /* Single-user app, no real auth, but a profile menu is the right shape
   * for the future (real name, real password, real auth). The avatar
   * shows an initial + a generated accent ring; the dropdown header
   * shows a name + a "local user" subtitle so it's obvious this is a
   * placeholder identity until settings adds a real display name. */
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(() => (window.__vh_tweaks?.get('theme') || 'light'));
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const displayName = 'You';
  const displaySub = 'local user · single-machine';
  const initial = displayName.replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase() || 'U';

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!menuRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    window.__vh_tweaks?.set('theme', next);
    setTheme(next);
    window.__vh_toast?.(`Theme: ${next}`, 'ok');
  };

  const openSettings = () => {
    window.__vh_tweaks?.open();
    setOpen(false);
  };

  const changePassword = () => {
    setOpen(false);
    /* Real password support is on the roadmap (would need a server-side
     * auth boundary the app doesn't have today). Surface it as a toast
     * so the menu item is discoverable but the user knows it's not live. */
    window.__vh_toast?.('Change password — coming soon', 'warn');
  };

  return (
    <div ref={menuRef} style={{ position: 'relative' }}>
      <button
        ref={buttonRef}
        type="button"
        className="profile"
        aria-label="Open profile menu"
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        title={displayName}
        onClick={() => setOpen((o) => !o)}
      >{initial}</button>
      {open && (
        <div
          className="profile-menu"
          role="menu"
          aria-label="Profile"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="pm-hd">
            <div className="pm-name">{displayName}</div>
            <div className="pm-sub">{displaySub}</div>
          </div>
          <button type="button" role="menuitem" className="pm-item" onClick={openSettings}>
            <span>Settings</span>
            <span className="pm-k">accent · density · theme</span>
          </button>
          <div className="pm-row" role="menuitem" aria-label={`Theme is ${theme}`}>
            <span className="pm-row-label">Light / Dark</span>
            <span className="pm-row-hint">{theme}</span>
            <button
              type="button"
              className="btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >{theme === 'dark' ? '☼' : '☾'}</button>
          </div>
          <div className="pm-sep" />
          <button type="button" role="menuitem" className="pm-item" onClick={changePassword}>
            <span>Change password</span>
            <span className="pm-k">soon</span>
          </button>
        </div>
      )}
    </div>
  );
}

function TopBar({ route, go }) {
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const newMenuRef = useRef(null);
  const newButtonRef = useRef(null);
  const crumbs = {
    today: ['Home', 'Today'],
    entries: ['Home','Submissions'],
    contests: ['Home','Contests'],
    repos: ['Home','Repos'],
    admin: ['Home','Admin'],
  }[route] || ['Home'];

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); setSearchOpen(true);
      }
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!newOpen) return;
    const onPointerDown = (e) => {
      if (!newMenuRef.current?.contains(e.target)) {
        setNewOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setNewOpen(false);
        newButtonRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [newOpen]);

  const newItems = [
    { type:'contest', label:'New contest', route:'contests' },
    { type:'submission', label:'New submission', route:'entries' },
    { type:'import_url', label:'Import URL', route:'entries' },
    { type:'scan_repos', label:'Scan repos', route:'repos' },
    { type:'source', label:'Add source', route:'admin' },
  ];

  const openNew = (item) => {
    go(item.route);
    setNewOpen(false);
    newButtonRef.current?.focus();
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('vh:new', { detail: { type: item.type } }));
    }, 0);
  };

  const results = useMemo(() => {
    if (!search || search.length < 2) return null;
    const q = search.toLowerCase();
    const hit = (s) => String(s || '').toLowerCase().includes(q);
    return [
      ...(window.ENTRIES || []).filter(e => hit(e.title) || hit(e.project) || hit(e.contest_name) || hit(e.hack)).slice(0,5).map(e => ({ kind:'submission', route:'entries', label: e.title, sub: [e.contest_name || e.hack, e.stage].filter(Boolean).join(' · ') })),
      ...(window.HACKS || []).filter(h => !h.hidden && (hit(h.name) || hit(h.code) || hit(h.host) || hit(h.website))).slice(0,5).map(h => ({ kind:'contest', route:'contests', label: `${h.code} · ${h.name}`, sub: [h.host, h.website].filter(Boolean).join(' · ') })),
      ...(window.REPOS || []).filter(r => hit(r.name) || hit(r.desc) || (r.tags || []).some(hit)).slice(0,5).map(r => ({ kind:'repo', route:'repos', label: r.name, sub: [r.status, r.git_info?.branch].filter(Boolean).join(' · ') })),
    ];
  }, [search]);

  return (
    <div className="hd">
      <div className="crumb mono">
        {crumbs.map((c, i) => (
          <React.Fragment key={i}>
            {i>0 && <span style={{opacity:0.4, margin:'0 6px'}}>/</span>}
            {i === crumbs.length - 1 ? <b>{c}</b> : <span>{c}</span>}
          </React.Fragment>
        ))}
      </div>
      <button type="button" className="hd-search" style={{cursor:'pointer'}} onClick={() => setSearchOpen(true)}>
        <span>⌕</span>
        <span>search submissions and contests…</span>
        <span style={{flex:1}} />
        <span className="kbd">⌘K</span>
      </button>
      <div className="hd-right">
        <NotificationsBell />
        <div ref={newMenuRef} style={{position:'relative'}}>
          <button
            ref={newButtonRef}
            type="button"
            className="btn btn-primary"
            aria-haspopup="menu"
            aria-expanded={newOpen}
            onClick={() => setNewOpen(o => !o)}
          >+ New</button>
          {newOpen && (
            <div
              role="menu"
              aria-label="Create new"
              style={{
                position:'absolute', right:0, top:'calc(100% + 6px)', zIndex:45,
                minWidth:180, background:'var(--bg)', border:'1px solid var(--border-2)',
                borderRadius:8, boxShadow:'0 10px 30px -10px oklch(0% 0 0 / 0.12)',
                padding:6
              }}
            >
              {newItems.map(item => (
                <button
                  key={item.type}
                  type="button"
                  role="menuitem"
                  onClick={() => openNew(item)}
                  style={{
                    display:'block', width:'100%', border:0, background:'transparent', color:'var(--fg)',
                    textAlign:'left', padding:'8px 10px', borderRadius:6, fontSize:13, cursor:'pointer'
                  }}
                >{item.label}</button>
              ))}
            </div>
          )}
        </div>
        <ProfileMenu />
      </div>

      {searchOpen && (
        <div role="presentation" onClick={() => setSearchOpen(false)} style={{
          position:'fixed', inset:0, background:'oklch(20% 0 0 / 0.25)', zIndex:50,
          display:'flex', justifyContent:'center', alignItems:'flex-start', paddingTop:'12vh'
        }}>
          <div role="dialog" aria-modal="true" aria-label="Search submissions and contests" onClick={(e)=>e.stopPropagation()} style={{
            width:560, background:'var(--bg)', borderRadius:10, border:'1px solid var(--border-2)',
            boxShadow:'0 20px 60px -10px oklch(0% 0 0 / 0.25)', overflow:'hidden'
          }}>
            <div style={{padding:'12px 14px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10}}>
              <span className="mono" style={{color:'var(--fg-3)'}}>⌕</span>
                <input aria-label="Search submissions and contests" autoFocus value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="search submissions and contests…"
                       style={{flex:1, border:0, outline:'none', fontSize:14, background:'transparent', color:'var(--fg)'}} />
              <span className="kbd">esc</span>
            </div>
            <div style={{maxHeight:400, overflow:'auto'}}>
              {results === null && <div className="dim" style={{padding:14, fontSize:12}}>type at least 2 characters</div>}
              {results && results.length === 0 && <div className="dim" style={{padding:14, fontSize:12}}>no matches</div>}
              {results && results.map((r,i) => (
                <button key={i} type="button" onClick={() => { go(r.route); setSearchOpen(false); setSearch(''); }} style={{padding:'10px 14px', border:0, borderBottom:'1px solid var(--border)', background:'transparent', color:'var(--fg)', width:'100%', display:'grid', gridTemplateColumns:'72px 1fr', gap:12, cursor:'pointer', textAlign:'left'}}>
                  <span className="mono" style={{fontSize:10.5, color:'var(--fg-3)', textTransform:'uppercase'}}>{r.kind}</span>
                  <div>
                    <div style={{fontWeight:500, fontSize:13}}>{r.label}</div>
                    <div className="mono" style={{fontSize:11, color:'var(--fg-3)', marginTop:2}}>{r.sub}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function App() {
  const [route, setRoute] = useState(() => {
    const hashRoute = normalizeRoute(window.location.hash);
    if (window.location.hash) return hashRoute;
    return normalizeRoute(localStorage.getItem('vh:route') || 'today');
  });
  const [app, setApp] = useState(() => {
    const stored = localStorage.getItem('vh:app');
    return stored === 'vibehack' || stored === 'vibetrack' || stored === 'both' ? stored : 'both';
  });
  const [, bump] = useState(0);
  useEffect(() => {
    localStorage.setItem('vh:route', route);
    if (window.location.hash !== `#${route}`) window.history.replaceState(null, '', `#${route}`);
  }, [route]);
  useEffect(() => {
    localStorage.setItem('vh:app', app);
  }, [app]);
  /* If the active route isn't part of the current app mode (e.g. user
   * switched to "Vibetrack" while looking at Admin), jump to that app's
   * default landing page so the page never looks empty. */
  useEffect(() => {
    if (!routesForApp(app).includes(route)) setRoute(defaultRouteForApp(app));
  }, [app, route]);
  useEffect(() => {
    const onHash = () => setRoute(normalizeRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    const h = () => bump(v => v + 1);
    window.addEventListener('vh:refresh', h);
    return () => window.removeEventListener('vh:refresh', h);
  }, []);
  const go = (k) => setRoute(normalizeRoute(k));

  // Keyboard shortcuts — G then C/E/R/A for routes, G then 1/2/3 for
  // the app switcher (Vibehack / Both / Vibetrack). Only fires for
  // routes the current app mode exposes, so the user can't accidentally
  // navigate to a hidden module via the keyboard.
  useEffect(() => {
    let gPending = 0;
    const allowed = routesForApp(app);
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'g' || e.key === 'G') { gPending = Date.now(); return; }
      if (gPending && Date.now() - gPending < 1200) {
        const lower = e.key.toLowerCase();
        const routeMap = { t:'today', c:'contests', e:'entries', r:'repos', a:'admin' };
        const appMap  = { '1':'vibehack', '2':'both', '3':'vibetrack' };
        if (routeMap[lower] && allowed.includes(routeMap[lower])) {
          setRoute(routeMap[lower]); e.preventDefault(); gPending = 0;
        } else if (appMap[lower]) {
          setApp(appMap[lower]); e.preventDefault(); gPending = 0;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [app]);

  return (
    <AgentsProvider>
      <Sidebar route={route} go={go} app={app} setApp={setApp} />
      <main className="main" data-screen-label={'VH · ' + route}>
        <TopBar route={route} go={go} />
        {route === 'today'     && <Today />}
        {route === 'contests'  && <Contests />}
        {route === 'entries'   && <Entries />}
        {route === 'repos'     && <Repos />}
        {route === 'admin'     && <AdminPanel />}
      </main>
    </AgentsProvider>
  );
}

window.__vh_bootstrap().then(() => {
  ReactDOM.createRoot(document.getElementById('app')).render(<App />);
});
