// Creates the shared Supabase client from the CDN build (window.supabase).
// If config is missing or the CDN failed to load, `window.sb` is null and the
// app runs on demo data, exactly like the React version did.
(function () {
  var c = window.VIGIZ_CONFIG || {};
  var ok = c.SUPABASE_URL && c.SUPABASE_ANON_KEY && !/YOUR_/.test(c.SUPABASE_URL + c.SUPABASE_ANON_KEY);
  window.sb = ok && window.supabase && window.supabase.createClient
    ? window.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY)
    : null;
})();
