// Shared by every page: connects to Supabase (accounts) using the public settings from /api/config.
// window.jgAuth resolves to a Supabase client, or null when accounts aren't set up yet.
window.jgAuth = (async () => {
  try {
    const c = await fetch('/api/config').then((r) => r.json());
    if (!c.url || !c.anonKey || !window.supabase) return null;
    return window.supabase.createClient(c.url, c.anonKey);
  } catch (e) {
    return null;
  }
})();
