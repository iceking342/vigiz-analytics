// Sign-in / sign-up page logic (index.html). Markup for both modes lives in the HTML;
// this script only toggles which variant is visible and talks to Supabase Auth.
(function () {
  "use strict";
  var sb = window.sb;
  var $ = function (s) { return document.querySelector(s); };
  var mode = "login";
  var form = $("#auth-form"), errBox = $("#auth-error");

  function setMode(m) {
    mode = m;
    document.querySelectorAll("[data-mode]").forEach(function (n) { n.hidden = n.dataset.mode !== m; });
    errBox.hidden = true;
  }
  function showError(msg) { errBox.textContent = msg; errBox.hidden = false; }
  function goApp() { location.replace("dashboard.html"); }

  async function boot() {
    // No Supabase configured: run the demo workspace.
    if (!sb) return goApp();
    var r = await sb.auth.getSession();
    if (r.data.session) return goApp();
    $("#page-loading").hidden = true;
    $("#auth-wrap").hidden = false;
  }

  $("#auth-toggle").addEventListener("click", function () { setMode(mode === "login" ? "signup" : "login"); });
  $("#auth-toggle-back").addEventListener("click", function () { setMode("login"); });

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    errBox.hidden = true;
    var creds = { email: form.elements.email.value, password: form.elements.password.value };
    var r = mode === "login" ? await sb.auth.signInWithPassword(creds) : await sb.auth.signUp(creds);
    if (r.error) showError(r.error.message);
    else if (mode === "signup" && !r.data.session) showError("Check your email to confirm your account, then sign in.");
    else goApp();
  });

  boot();
})();
