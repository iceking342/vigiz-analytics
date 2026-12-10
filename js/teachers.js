// Teachers page: lists school staff (table `staff`) and the class each one is class teacher of.
// Markup is in teachers.html.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  var staff = [], search = "";

  function name(t) { return ((t.title ? t.title + " " : "") + t.full_name).trim(); }
  function subjectsOf(t) {
    var n = [];
    (t.class_subject_teachers || []).forEach(function (a) { if (a.subjects && n.indexOf(a.subjects.name) < 0) n.push(a.subjects.name); });
    return n.sort().join(", ") || "—";
  }
  function classesOf(t) {
    return (t.classes || []).map(function (c) { return (c.name + " " + (c.stream || "")).trim(); }).join(", ") || "—";
  }

  function render() {
    var q = search.toLowerCase();
    var list = staff.filter(function (t) {
      return (name(t) + " " + subjectsOf(t) + " " + (t.staff_number || "") + " " + (t.department || "") + " " + classesOf(t)).toLowerCase().indexOf(q) >= 0;
    });
    var body = $("#teachers-body");
    body.replaceChildren.apply(body, list.map(function (t) {
      var tr = V.clone("tpl-teacher-row");
      var parts = t.full_name.split(" ");
      V.fill(tr, { initials: (parts[0] || "?")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : ""), name: name(t), number: t.staff_number || "—", department: t.department || "—", subject: subjectsOf(t), taught: (t.class_subject_teachers || []).length, classes: classesOf(t) });
      var login = tr.querySelector('[data-f="login"]'), link = tr.querySelector('[data-f="link"]');
      login.textContent = t.user_id ? "Linked" : "Not linked";
      if (!t.user_id && V.role === "school_admin") {
        link.hidden = false;
        link.addEventListener("click", function () { linkLogin(t); });
      }
      return tr;
    }));
    $("#teacher-result-count").textContent = list.length + " results";
    $("#teachers-empty").hidden = list.length > 0;
  }

  var classList = [];

  // Gives a staff member a login: the person signs up first, then an admin links their email here.
  // The server (RPC link_teacher_account) adds the "teacher" role, which is what allows entering marks.
  async function linkLogin(t) {
    var email = window.prompt("Email address " + name(t) + " signed up with:");
    if (!email) return;
    var r = await V.sb.rpc("link_teacher_account", { p_staff_id: t.id, p_email: email.trim() });
    if (r.error) { V.notify(r.error.message); return; }
    V.notify(name(t) + " can now sign in as a teacher");
    await loadStaff();
  }

  async function loadStaff() {
    var r = await V.sb.from("staff").select("id,user_id,staff_number,full_name,title,department,classes:classes!class_teacher_id(name,stream,level),class_subject_teachers(subjects(name))").eq("school_id", V.schoolId).order("staff_number");
    if (r.error) { V.notify(r.error.message); return false; }
    staff = r.data || [];
    staff.forEach(function (t) { t.classes.sort(function (a, b) { return (a.level - b.level) || String(a.stream).localeCompare(String(b.stream)); }); });
    $("#teachers-total").textContent = staff.length;
    render();
    return true;
  }

  // Classes for the "class teacher of" dropdown; a class that already has a teacher says who.
  async function loadClasses() {
    var cr = await V.sb.from("classes").select("id,name,stream,level,staff:class_teacher_id(title,full_name)").eq("school_id", V.schoolId).order("level").order("stream");
    classList = cr.data || [];
    var sel = $("#teacher-class");
    var opts = classList.map(function (c) {
      var o = document.createElement("option");
      o.value = c.id;
      o.textContent = (c.name + " " + (c.stream || "")).trim() + (c.staff ? " — currently " + ((c.staff.title ? c.staff.title + " " : "") + c.staff.full_name) : " — no class teacher");
      o.dataset.taken = c.staff ? "1" : "";
      return o;
    });
    sel.append.apply(sel, opts);
  }

  async function nextStaffNumber() {
    var nums = staff.map(function (t) { var m = /(\d+)$/.exec(t.staff_number || ""); return m ? +m[1] : 0; });
    return "STF-" + String(Math.max(0, Math.max.apply(null, nums.concat(staff.length))) + 1).padStart(3, "0");
  }

  function setupAdd() {
    var btn = $("#add-teacher-btn"), modal = $("#teacher-modal"), form = $("#teacher-form");
    if (V.role !== "school_admin") return; // button stays hidden; RLS also limits writes to admins
    btn.hidden = false;
    var open = function () { modal.hidden = false; form.elements.full_name.focus(); };
    var close = function () { modal.hidden = true; form.reset(); $("#teacher-class-note").hidden = true; };
    btn.addEventListener("click", open);
    modal.addEventListener("click", function (e) { if (e.target === modal || e.target.closest("[data-teacher-close]")) close(); });
    form.elements.class_id.addEventListener("change", function (e) {
      var o = e.target.selectedOptions[0];
      $("#teacher-class-note").hidden = !(o && o.dataset.taken);
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = form.elements, name = f.full_name.value.trim(), dept = f.department.value.trim();
      var classId = f.class_id.value, failed = false;
      if (!name || !dept) return;
      var submit = form.querySelector("[data-submit]");
      submit.disabled = true; $("[data-idle]", submit).hidden = true; $("[data-busy]", submit).hidden = false;
      try {
        var row = { school_id: V.schoolId, full_name: name, title: f.title.value || null, department: dept, staff_number: f.staff_number.value.trim() || await nextStaffNumber() };
        var r = await V.sb.from("staff").insert(row).select("id").single();
        if (r.error) { V.notify(r.error.code === "23505" ? "That staff number is already in use" : r.error.message); return; }
        if (classId) {
          var u = await V.sb.from("classes").update({ class_teacher_id: r.data.id }).eq("id", classId).select("id");
          if (u.error || !u.data.length) { failed = true; V.notify("Teacher saved, but the class could not be assigned"); }
          else { $("#teacher-class").length = 1; await loadClasses(); }
        }
        close();
        await loadStaff();
        if (!failed) V.notify("Teacher added");
      } finally {
        submit.disabled = false; $("[data-idle]", submit).hidden = false; $("[data-busy]", submit).hidden = true;
      }
    });
  }

  await V.ready;
  if (!V.sb || !V.schoolId) return;
  $("#teacher-search").addEventListener("input", function (e) { search = e.target.value; render(); });
  if (await loadStaff()) { await loadClasses(); setupAdd(); }
})();
