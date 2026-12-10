// Settings page: profile, password, school details (admins), notification preferences.
// Markup is in settings.html.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  if (!$("#settings-root")) return;
  await V.ready;

  var user = V.session && V.session.user;
  var isAdmin = !V.sb || V.role === "school_admin";

  // ---------- profile ----------
  var profile = $("#profile-form");
  profile.elements.full_name.value = (user && user.user_metadata && user.user_metadata.full_name) || "";
  profile.elements.email.value = (user && user.email) || "demo@vigiz.local";
  profile.elements.title.value = (user && user.user_metadata && user.user_metadata.title) || "";

  // Profile picture: cropped square, shrunk to 256px, uploaded to the public `avatars` bucket under the user's own folder.
  function squareJpeg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var side = Math.min(img.width, img.height), c = document.createElement("canvas");
        c.width = c.height = 256;
        c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("Could not process that image")); }, "image/jpeg", 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image")); };
      img.src = url;
    });
  }
  function syncClear() { $("#avatar-clear").hidden = !(user && user.user_metadata && user.user_metadata.avatar_url); }
  async function setAvatar(url) {
    var r = await V.sb.auth.updateUser({ data: { avatar_url: url } });
    if (r.error) throw r.error;
    user = V.session.user = r.data.user;
    V.paint(); syncClear();
  }
  syncClear();
  $("#avatar-pick").addEventListener("click", function () {
    if (!V.sb || !user) { V.notify("Sign in to set a profile picture"); return; }
    $("#avatar-file").click();
  });
  $("#avatar-file").addEventListener("change", async function (e) {
    var file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { V.notify("Choose an image under 10 MB"); return; }
    try {
      var blob = await squareJpeg(file), path = user.id + "/avatar.jpg";
      var up = await V.sb.storage.from("avatars").upload(path, blob, { upsert: true, contentType: "image/jpeg" });
      if (up.error) throw up.error;
      await setAvatar(V.sb.storage.from("avatars").getPublicUrl(path).data.publicUrl + "?v=" + Date.now());
      V.notify("Profile picture updated");
    } catch (err) { V.notify(err.message || "Could not upload the picture"); }
  });
  $("#avatar-clear").addEventListener("click", async function () {
    try {
      await V.sb.storage.from("avatars").remove([user.id + "/avatar.jpg"]);
      await setAvatar(null);
      V.notify("Profile picture removed");
    } catch (err) { V.notify(err.message || "Could not remove the picture"); }
  });

  profile.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!V.sb) { V.notify("Sign in to save your profile"); return; }
    var name = profile.elements.full_name.value.trim();
    var r = await V.sb.auth.updateUser({ data: { full_name: name, title: profile.elements.title.value.trim() } });
    if (r.error) { V.notify(r.error.message); return; }
    V.session.user = r.data.user;
    V.paint();
    V.notify("Profile saved");
  });

  // ---------- password ----------
  var pw = $("#password-form");
  pw.addEventListener("submit", async function (e) {
    e.preventDefault();
    var a = pw.elements.password.value, b = pw.elements.confirm.value;
    if (!V.sb) { V.notify("Sign in to change your password"); return; }
    if (a.length < 8) { V.notify("Password must be at least 8 characters"); return; }
    if (a !== b) { V.notify("Passwords do not match"); return; }
    var r = await V.sb.auth.updateUser({ password: a });
    if (r.error) { V.notify(r.error.message); return; }
    pw.reset();
    V.notify("Password changed");
  });

  // ---------- school details ----------
  var school = $("#school-edit-form");
  var fields = Array.prototype.slice.call(school.elements);
  function lock(msg) {
    fields.forEach(function (f) { f.disabled = true; });
    $("#school-note").textContent = msg;
  }
  if (!V.sb) lock("Connect Supabase to edit school details");
  else if (!V.schoolId) lock("Create your school workspace first");
  else {
    var sr = await V.sb.from("schools").select("name,code,county,timezone").eq("id", V.schoolId).single();
    if (sr.error) lock("Could not load school details");
    else {
      Object.keys(sr.data).forEach(function (k) {
        var el = school.elements[k];
        if (!el) return;
        if (k === "timezone" && sr.data[k] && !Array.prototype.some.call(el.options, function (o) { return o.value === sr.data[k]; })) {
          el.add(new Option(sr.data[k], sr.data[k]));
        }
        el.value = sr.data[k] || (k === "timezone" ? "Africa/Nairobi" : "");
      });
      if (!isAdmin) lock("Only school administrators can edit these details");
    }
  }
  school.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!isAdmin || !V.schoolId) return;
    var f = school.elements;
    var row = { name: f.name.value.trim(), code: f.code.value.trim() || null, county: f.county.value.trim() || null, timezone: f.timezone.value };
    if (!row.name) return;
    var r = await V.sb.from("schools").update(row).eq("id", V.schoolId).select("name");
    if (r.error) { V.notify(r.error.message); return; }
    if (!r.data.length) { V.notify("You do not have permission to edit this school"); return; }
    V.schoolName = row.name;
    V.paint();
    V.studentsChanged(); // refreshes the cached workspace with the new school name
    V.notify("School details saved");
  });

  // ---------- notification preferences (this browser) ----------
  var prefs = $("#prefs-form"), p = V.prefs();
  ["events", "attendance", "students"].forEach(function (k) { prefs.elements[k].checked = !!p[k]; });
  prefs.elements.threshold.value = p.threshold;
  $("#threshold-out").textContent = p.threshold;
  prefs.elements.threshold.addEventListener("input", function () { $("#threshold-out").textContent = prefs.elements.threshold.value; });
  prefs.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = prefs.elements;
    var next = { events: f.events.checked, attendance: f.attendance.checked, students: f.students.checked, threshold: +f.threshold.value };
    try { localStorage.setItem("vigiz.prefs", JSON.stringify(next)); } catch (x) { V.notify("Could not save preferences"); return; }
    V.loadNotifications();
    V.notify("Preferences saved");
  });
})();
