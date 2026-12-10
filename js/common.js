// Shared logic for every app page. NO markup lives here: all HTML is in the page
// files; this script only wires behaviour, loads data and fills text / toggles `hidden`.
//
// Markup contract used across pages:
//   data-bind="name"       text filled from Vigiz state (schoolName, dbState, today, greeting, userName, userInitial)
//   data-when="school|no-school|setup"   element shown only in that workspace state
//   data-action="..."      click handlers defined below
//   data-notify="message"  click shows a toast
//   <template id="...">    row blueprints cloned by page scripts
(function () {
  "use strict";
  var V = (window.Vigiz = {});
  V.sb = window.sb || null; // Supabase client from js/supabase.js (CDN build); null => demo mode
  V.session = null;
  V.schoolId = null;
  V.schoolName = "My school";
  V.dbState = "Demo preview";

  var demoStudents = [
    ["ST-2401", "Amara", "Wanjiku", "Grade 8", "East", 92, 98],
    ["ST-2402", "Brian", "Otieno", "Grade 8", "West", 86, 94],
    ["ST-2403", "Chloe", "Njeri", "Grade 7", "East", 78, 91],
    ["ST-2404", "David", "Kamau", "Grade 9", "North", 73, 88],
    ["ST-2405", "Ethan", "Mwangi", "Grade 8", "East", 89, 96],
    ["ST-2406", "Faith", "Achieng", "Grade 7", "West", 95, 99],
    ["ST-2407", "Grace", "Wambui", "Grade 9", "North", 82, 93],
    ["ST-2408", "Hassan", "Ali", "Grade 8", "West", 68, 85]
  ].map(function (r) {
    return { id: r[0], first_name: r[1], last_name: r[2], class: r[3], stream: r[4], score: r[5], attendance: r[6], status: "Active" };
  });
  V.students = V.sb ? [] : demoStudents;

  // ---------- tiny DOM helpers ----------
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  V.$ = $; V.$$ = $$;
  V.show = function (el, on) { if (typeof el === "string") el = $(el); if (el) el.hidden = on === false; };
  V.hide = function (el) { V.show(el, false); };

  // Set textContent of [data-f="key"] descendants from an object.
  V.fill = function (root, data) {
    Object.keys(data).forEach(function (k) {
      $$('[data-f="' + k + '"]', root).forEach(function (n) { n.textContent = data[k]; });
    });
    return root;
  };
  V.clone = function (templateId) { return document.getElementById(templateId).content.firstElementChild.cloneNode(true); };
  V.words = function (s) { return String(s).replace(/_/g, " "); };

  // A student table row from a <template> (shared by dashboard + students pages).
  V.studentRow = function (templateId, s, i) {
    var tr = V.clone(templateId);
    tr.dataset.id = s.id;
    var av = $(".student-avatar", tr);
    if (av) av.classList.add("a" + (i % 5));
    V.fill(tr, {
      initials: (s.first_name || "?")[0] + (s.last_name || "")[0],
      name: s.first_name + " " + s.last_name,
      meta: (s.admission_number || s.id) + (s.gender ? " · " + V.words(s.gender) : ""),
      class: s.class || "—",
      stream: s.stream || "",
      score: s.score ? s.score + "%" : "—",
      attendance: s.attendance ? s.attendance + "%" : "—",
      status: s.status || "active"
    });
    var sw = $('[data-f="streamWrap"]', tr);
    if (sw) sw.hidden = !(s.stream && s.stream !== "—");
    var more = $(".more-btn", tr);
    if (more) more.setAttribute("aria-label", "Actions for " + s.first_name + " " + s.last_name);
    return tr;
  };

  // Fills the #student-perf section (average, class average, by-subject bars, results) for one student.
  // `isCurrent()` lets a slow response be dropped when another student was opened meanwhile.
  var pct1 = function (n) { return (Math.round(n * 10) / 10) + "%"; };
  V.loadStudentPerformance = async function (s, isCurrent) {
    var box = $("#student-perf");
    box.hidden = !V.sb || !V.schoolId;
    if (box.hidden) return;
    ["#sp-average", "#sp-class-average", "#sp-count"].forEach(function (k) { $(k).textContent = "…"; });
    $("#sp-subjects").replaceChildren(); $("#sp-results").replaceChildren(); $("#sp-empty").hidden = true;
    var r = await V.sb.from("marks").select("score,exam_subjects(max_score,class_id,subjects(name),exams(name,starts_on,created_at))")
      .eq("school_id", V.schoolId).eq("student_id", s.id).limit(2000);
    if (!isCurrent()) return; // another student was opened meanwhile
    if (r.error) { V.notify(r.error.message); return; }
    var rows = [], bySub = {}, total = 0, classId = null;
    (r.data || []).forEach(function (m) {
      var es = m.exam_subjects, max = es && Number(es.max_score);
      if (!es || !max || m.score == null) return;
      var p = Number(m.score) / max * 100, sub = es.subjects ? es.subjects.name : "Subject";
      classId = es.class_id;
      rows.push({ exam: es.exams ? es.exams.name : "Exam", when: es.exams ? (es.exams.starts_on || es.exams.created_at || "") : "", subject: sub, mark: Number(m.score) + " / " + max, p: p });
      var a = bySub[sub] || (bySub[sub] = { sum: 0, n: 0 }); a.sum += p; a.n++;
      total += p;
    });
    $("#sp-empty").hidden = rows.length > 0;
    $("#sp-average").textContent = rows.length ? pct1(total / rows.length) : "—";
    $("#sp-count").textContent = rows.length;
    $("#sp-class-average").textContent = "—";
    var sl = $("#sp-subjects");
    sl.replaceChildren.apply(sl, Object.keys(bySub).sort().map(function (n) {
      var avg = bySub[n].sum / bySub[n].n, li = V.clone("tpl-sp-subject");
      V.fill(li, { name: n, pct: pct1(avg) });
      li.querySelector('[data-f="bar"]').style.width = Math.min(100, avg) + "%";
      return li;
    }));
    rows.sort(function (a, b) { return String(b.when).localeCompare(String(a.when)) || a.subject.localeCompare(b.subject); });
    var tb = $("#sp-results");
    tb.replaceChildren.apply(tb, rows.map(function (x) {
      var tr = V.clone("tpl-sp-result");
      V.fill(tr, { exam: x.exam, subject: x.subject, mark: x.mark, pct: pct1(x.p) });
      return tr;
    }));
    if (classId) {
      var c = await V.sb.rpc("class_mark_averages", { p_school_id: V.schoolId });
      var mine = (c.data || []).filter(function (x) { return x.class_id === classId; })[0];
      if (mine && isCurrent()) $("#sp-class-average").textContent = pct1(Number(mine.average));
    }
  };

  // ---------- shared student filters (Students, Dashboard, Analytics) ----------
  var FKEY = "vigiz.filters";
  V.filters = { status: "", gender: "", class: "" };
  try { Object.assign(V.filters, JSON.parse(sessionStorage.getItem(FKEY) || "{}")); } catch (e) {}
  V.hasClass = function (s) { return !!s.class && s.class !== "—"; };
  V.classLabel = function (s) { return (s.class + (s.stream && s.stream !== "—" ? " " + s.stream : "")).trim(); };
  V.filterCount = function () { return (V.filters.status ? 1 : 0) + (V.filters.gender ? 1 : 0) + (V.filters.class ? 1 : 0); };
  V.matchesFilters = function (s) {
    var f = V.filters;
    if (f.status && (s.status || "active").toLowerCase() !== f.status) return false;
    if (f.gender && s.gender !== f.gender) return false;
    if (f.class && (f.class === "__none" ? V.hasClass(s) : V.classLabel(s) !== f.class)) return false;
    return true;
  };
  function syncFilterUI() {
    var sel = $("#filter-class");
    if (!sel) return;
    var names = [];
    V.students.forEach(function (s) { if (V.hasClass(s) && names.indexOf(V.classLabel(s)) < 0) names.push(V.classLabel(s)); });
    names.sort(function (x, y) { return x.localeCompare(y, undefined, { numeric: true }); });
    sel.replaceChildren.apply(sel, [sel.options[0], sel.options[1]].concat(names.map(function (n) {
      var o = document.createElement("option");
      o.value = n; o.textContent = n;
      return o;
    })));
    if (V.filters.class && V.filters.class !== "__none" && names.indexOf(V.filters.class) < 0) V.filters.class = "";
    sel.value = V.filters.class;
    $("#filter-status").value = V.filters.status;
    $("#filter-gender").value = V.filters.gender;
    var n = V.filterCount(), badge = $("#filter-badge");
    badge.textContent = n; badge.hidden = !n;
  }
  function filtersChanged() {
    try { sessionStorage.setItem(FKEY, JSON.stringify(V.filters)); } catch (e) {}
    syncFilterUI();
    document.dispatchEvent(new CustomEvent("filters:changed"));
  }
  // Call once per page that has the filter panel markup (after Vigiz.ready).
  V.initFilters = function () {
    if (!$("#filter-toggle")) return;
    var panel = $("#filter-panel"), toggle = $("#filter-toggle");
    function setOpen(open) { panel.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); }
    setOpen(V.filterCount() > 0);
    toggle.addEventListener("click", function () { setOpen(panel.hidden); });
    ["status", "gender", "class"].forEach(function (k) {
      $("#filter-" + k).addEventListener("change", function (e) { V.filters[k] = e.target.value; filtersChanged(); });
    });
    $("#filter-clear").addEventListener("click", function () {
      V.filters.status = V.filters.gender = V.filters.class = "";
      filtersChanged();
    });
    document.addEventListener("students:changed", syncFilterUI);
    syncFilterUI();
  };

  // ---------- toast ----------
  var toastTimer;
  V.notify = function (msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    $("#toast-msg").textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2800);
  };

  // ---------- chrome (sidebar, header, heading) ----------
  function bind(name, value) {
    $$('[data-bind="' + name + '"]').forEach(function (n) { n.textContent = value; });
  }
  function greeting() {
    var h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }
  function todayLabel() {
    var d = new Date();
    var wd = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"][d.getDay()];
    var mo = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"][d.getMonth()];
    return wd + ", " + String(d.getDate()).padStart(2, "0") + " " + mo + " " + d.getFullYear();
  }
  V.paint = function () {
    var email = V.session && V.session.user && V.session.user.email;
    bind("schoolName", V.schoolName);
    bind("dbState", V.dbState);
    bind("today", todayLabel());
    bind("greeting", greeting());
    var meta = V.session && V.session.user && V.session.user.user_metadata;
    var shown = (meta && meta.full_name) || (email ? email.split("@")[0] : "School Admin");
    bind("userName", shown);
    bind("userInitial", shown[0].toUpperCase());
    bind("userTitle", (meta && meta.title) || "Administrator");
    var pic = meta && meta.avatar_url;
    $$("[data-avatar]").forEach(function (img) {
      if (pic) img.src = pic; else img.removeAttribute("src");
      img.hidden = !pic;
      if (img.previousElementSibling) img.previousElementSibling.hidden = !!pic;
    });
    $$("[data-when]").forEach(function (n) {
      var w = n.dataset.when;
      n.hidden = w === "school" ? !V.schoolId : w === "no-school" ? !!V.schoolId : w === "setup" ? !(!V.schoolId && V.session) : false;
    });
  };

  // ---------- data ----------
  // Class/stream come from the student's current enrolment (V.enrolments[studentId]).
  V.enrolments = {};
  V.averages = {}; // studentId -> average mark %, from the marks table
  function dbStudent(row) {
    var c = V.enrolments[row.id];
    return Object.assign({}, row, { class: c ? c.name : "—", stream: c && c.stream ? c.stream : "—", score: V.averages[row.id] || 0, attendance: 0 });
  }
  V.dbStudent = dbStudent;
  // The workspace (membership + students) is cached in sessionStorage so page switches paint at once;
  // every page then refreshes it in the background and re-renders through "students:changed".
  var WS_KEY = "vigiz.workspace";
  function saveWs() {
    if (!V.schoolId || !V.session) return;
    try {
      sessionStorage.setItem(WS_KEY, JSON.stringify({ uid: V.session.user.id, schoolId: V.schoolId, role: V.role, schoolName: V.schoolName, students: V.students, enrolments: V.enrolments }));
    } catch (e) {}
  }
  function loadWs() {
    try {
      var c = JSON.parse(sessionStorage.getItem(WS_KEY));
      return c && V.session && c.uid === V.session.user.id ? c : null;
    } catch (e) { return null; }
  }
  function changed() { saveWs(); document.dispatchEvent(new CustomEvent("students:changed")); }
  V.studentsChanged = changed;

  // Looks up the user's school membership, then loads up to 100 students.
  V.loadWorkspace = async function () {
    var c = loadWs();
    if (c) {
      V.schoolId = c.schoolId; V.role = c.role; V.schoolName = c.schoolName;
      V.students = c.students; V.enrolments = c.enrolments || {}; V.dbState = "Connected to Supabase";
      V.paint();
      fetchWorkspace(); // refresh in the background; pages re-render on "students:changed"
      return;
    }
    await fetchWorkspace();
  };
  async function fetchWorkspace() {
    var uid = V.session && V.session.user && V.session.user.id;
    if (!V.sb || !uid) return;
    var m = await V.sb.from("school_memberships").select("school_id, role, schools(name)").eq("user_id", uid).limit(1);
    if (m.error) {
      console.warn("Could not load school membership:", m.error.message);
      V.dbState = "Workspace lookup failed"; V.paint(); return;
    }
    var membership = m.data && m.data[0];
    if (!membership) {
      V.schoolId = null; V.schoolName = "My school"; V.students = [];
      V.dbState = "No school workspace linked"; V.paint(); changed(); return;
    }
    V.schoolId = membership.school_id;
    V.role = membership.role;
    if (membership.schools && membership.schools.name) V.schoolName = membership.schools.name;
    var r = await V.sb.from("students")
      .select("id,admission_number,first_name,last_name,date_of_birth,gender,status")
      .eq("school_id", membership.school_id).order("created_at", { ascending: false }).limit(100);
    if (!r.error && r.data) {
      V.enrolments = {};
      if (r.data.length) {
        var er = await V.sb.from("student_enrollments").select("student_id, classes(name,stream)")
          .eq("school_id", membership.school_id).is("ended_on", null)
          .in("student_id", r.data.map(function (x) { return x.id; }));
        if (er.error) console.warn("Could not load enrolments:", er.error.message);
        (er.data || []).forEach(function (e) { if (e.classes && !V.enrolments[e.student_id]) V.enrolments[e.student_id] = e.classes; });
      }
      V.averages = {};
      if (r.data.length) {
        var mr = await V.sb.from("marks").select("student_id,score,exam_subjects(max_score)")
          .eq("school_id", membership.school_id).in("student_id", r.data.map(function (x) { return x.id; })).limit(10000);
        if (mr.error) console.warn("Could not load marks:", mr.error.message);
        var acc = {};
        (mr.data || []).forEach(function (m) {
          var max = Number(m.exam_subjects && m.exam_subjects.max_score);
          if (!max || m.score == null) return;
          var a = acc[m.student_id] || (acc[m.student_id] = { sum: 0, n: 0 });
          a.sum += (Number(m.score) / max) * 100; a.n++;
        });
        Object.keys(acc).forEach(function (id) { V.averages[id] = Math.round((acc[id].sum / acc[id].n) * 10) / 10; });
      }
      V.students = r.data.map(dbStudent);
      V.dbState = "Connected to Supabase";
    } else {
      V.dbState = "Student data unavailable";
      console.warn(r.error && r.error.message);
    }
    V.paint(); changed();
  }

  // ---------- modals: add student + school setup (markup is in every page) ----------
  function resetForm(form) { form.reset(); }

  async function addStudent(form) {
    var f = form.elements;
    var n = {
      admission_number: f.admission_number.value, first_name: f.first_name.value, last_name: f.last_name.value,
      date_of_birth: f.date_of_birth.value, gender: f.gender.value
    };
    if (!n.first_name || !n.last_name || !n.admission_number) return;
    if (V.session && V.sb) {
      var r = await V.sb.from("students").insert({
        school_id: V.schoolId, admission_number: n.admission_number,
        first_name: n.first_name.trim(), last_name: n.last_name.trim(),
        date_of_birth: n.date_of_birth || null, gender: n.gender || null
      }).select().single();
      if (r.error) { V.notify(r.error.message); return; }
      V.students.unshift(dbStudent(r.data));
    } else {
      V.students.unshift(Object.assign({}, n, { id: n.admission_number, class: "—", stream: "—", score: 0, attendance: 0, status: "active" }));
    }
    V.hide("#add-modal"); resetForm(form);
    V.notify("Student registered successfully");
    changed();
    if (V.session && V.sb) await V.loadWorkspace();
  }

  async function createSchool(form) {
    var f = form.elements, name = f.school_name.value.trim();
    if (!V.sb || !V.session || !V.session.user || !name) return;
    var btn = $("[data-submit]", form), idle = $("[data-idle]", btn), busy = $("[data-busy]", btn);
    $$("button", form).forEach(function (b) { b.disabled = true; });
    $("#school-close").disabled = true; idle.hidden = true; busy.hidden = false;
    try {
      var r = await V.sb.rpc("create_school_workspace", {
        p_name: name, p_code: f.code.value.trim() || null, p_county: f.county.value.trim() || null
      });
      if (r.error) throw r.error;
      V.schoolId = r.data; V.schoolName = name;
      resetForm(form); V.hide("#school-modal");
      V.notify("School workspace created successfully.");
      await V.loadWorkspace();
    } catch (err) {
      console.error("School setup failed:", err);
      V.notify(err.message || "Could not create the school workspace.");
    } finally {
      $$("button", form).forEach(function (b) { b.disabled = false; });
      $("#school-close").disabled = false; idle.hidden = false; busy.hidden = true;
      V.paint();
    }
  }

  var actions = {
    "open-nav": function () { $("#sidebar").classList.add("open"); },
    "close-nav": function () { $("#sidebar").classList.remove("open"); },
    "open-add": function () { V.show("#add-modal"); },
    "close-add": function () { V.hide("#add-modal"); },
    "open-school": function () { V.show("#school-modal"); },
    "close-school": function () { if (!$("#school-close").disabled) V.hide("#school-modal"); },
    "toggle-notif": function () {
      var p = $("#notif-panel"); if (!p) return;
      p.hidden = !p.hidden;
      var b = document.querySelector('[data-action="toggle-notif"]');
      if (b) b.setAttribute("aria-expanded", String(!p.hidden));
    },
    "notif-read": function () {
      var ids = notifs.map(function (n) { return n.id; });
      try { localStorage.setItem(READ_KEY, JSON.stringify(ids)); } catch (e) {}
      renderNotifs();
    },
    "sign-out": async function () {
      try { sessionStorage.removeItem(WS_KEY); } catch (e) {}
      if (V.sb) await V.sb.auth.signOut();
      location.href = "index.html";
    }
  };

  document.addEventListener("click", function (e) {
    if (!e.target.closest(".notif-wrap")) { var np = $("#notif-panel"); if (np) np.hidden = true; }
    var bd = e.target.closest("[data-backdrop]");
    if (bd && e.target === bd) { var a = actions[bd.dataset.backdrop]; if (a) a(); return; }
    var el = e.target.closest("[data-action]");
    if (el && actions[el.dataset.action]) { actions[el.dataset.action](el); return; }
    var n = e.target.closest("[data-notify]");
    if (n) V.notify(n.dataset.notify);
  });
  document.addEventListener("submit", function (e) {
    if (e.target.id === "add-student-form") { e.preventDefault(); addStudent(e.target); }
    else if (e.target.id === "school-form") { e.preventDefault(); createSchool(e.target); }
  });

  // ---------- notifications (bell in the topbar) ----------
  // Built from the school calendar (events in the next 14 days or running now), the latest attendance
  // day, and students added in the last 7 days.
  var READ_KEY = "vigiz.notif.read", notifs = [];
  V.prefs = function () {
    var d = { events: true, attendance: true, students: true, threshold: 85 };
    try { return Object.assign(d, JSON.parse(localStorage.getItem("vigiz.prefs")) || {}); } catch (e) { return d; }
  };
  function readIds() { try { return JSON.parse(localStorage.getItem(READ_KEY)) || []; } catch (e) { return []; } }
  function dayDiff(iso) {
    var p = iso.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]), t = new Date();
    return Math.round((d - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
  }
  function when(ev) {
    var a = dayDiff(ev.start_date), b = ev.end_date ? dayDiff(ev.end_date) : a;
    if (a < 0 && b >= 0) return "Happening now";
    return a === 0 ? "Today" : a === 1 ? "Tomorrow" : "In " + a + " days";
  }
  function renderNotifs() {
    var list = $("#notif-list"); if (!list) return;
    var read = readIds();
    list.replaceChildren.apply(list, notifs.map(function (n) {
      var li = V.clone("tpl-notif");
      V.fill(li, { title: n.title, meta: n.meta });
      if (read.indexOf(n.id) >= 0) li.classList.add("read");
      return li;
    }));
    $("#notif-empty").hidden = notifs.length > 0;
    $("#notif-dot").hidden = !notifs.some(function (n) { return read.indexOf(n.id) < 0; });
  }
  // Attendance: the latest day with records (last 7 days) summarised; a warning when under 85% present,
  // and a reminder when nothing has been marked yet on a weekday.
  async function attendanceNotifs(iso, threshold) {
    var since = new Date(); since.setDate(since.getDate() - 7);
    var r = await V.sb.from("attendance").select("attendance_date,status").eq("school_id", V.schoolId)
      .gte("attendance_date", iso(since)).order("attendance_date", { ascending: false }).limit(5000);
    if (r.error) return [];
    var today = iso(new Date()), dow = new Date().getDay(), out = [];
    var latest = r.data.length ? r.data[0].attendance_date : null;
    if (latest !== today && dow !== 0 && dow !== 6) {
      out.push({ id: "att-missing:" + today, title: "Attendance not marked today", meta: "Open the Attendance page to record it" });
    }
    if (latest) {
      var rows = r.data.filter(function (x) { return x.attendance_date === latest; });
      var c = { present: 0, absent: 0, late: 0, excused: 0 };
      rows.forEach(function (x) { if (c[x.status] !== undefined) c[x.status]++; });
      var pct = Math.round(((c.present + c.late) / rows.length) * 100);
      var day = latest === today ? "Today" : latest;
      out.push({
        id: "att:" + latest + ":" + rows.length,
        title: (pct < threshold ? "Low attendance: " : "Attendance: ") + pct + "% present",
        meta: day + " · " + c.absent + " absent, " + c.late + " late, " + c.excused + " excused"
      });
    }
    return out;
  }
  // New students added in the last 7 days, grouped into one notification.
  async function studentNotifs() {
    var since = new Date(); since.setDate(since.getDate() - 7);
    var r = await V.sb.from("students").select("id,created_at", { count: "exact" }).eq("school_id", V.schoolId)
      .gte("created_at", since.toISOString()).order("created_at", { ascending: false }).limit(1);
    if (r.error || !r.count) return [];
    return [{ id: "students:" + r.count + ":" + r.data[0].created_at, title: r.count + (r.count === 1 ? " new student" : " new students") + " added", meta: "In the last 7 days · latest " + new Date(r.data[0].created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) }];
  }
  V.loadNotifications = async function () {
    if (!$("#notif-list")) return;
    notifs = [];
    if (V.sb && V.schoolId) {
      var from = new Date(), to = new Date(); to.setDate(to.getDate() + 14);
      var iso = function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
      var r = await V.sb.from("school_events").select("id,title,start_date,end_date")
        .eq("school_id", V.schoolId).lte("start_date", iso(to)).or("end_date.gte." + iso(from) + ",and(end_date.is.null,start_date.gte." + iso(from) + ")")
        .order("start_date").limit(10);
      if (!r.error) notifs = r.data.map(function (ev) { return { id: ev.id, title: ev.title, meta: when(ev) }; });
      var pf = V.prefs();
      if (!pf.events) notifs = [];
      if (pf.attendance) notifs = notifs.concat(await attendanceNotifs(iso, pf.threshold));
      if (pf.students) notifs = notifs.concat(await studentNotifs());
    }
    renderNotifs();
  };
  // Warm the next page while the pointer is over a sidebar link.
  var prefetched = {};
  function prefetch(e) {
    var a = e.target.closest && e.target.closest("a.nav-item[href]");
    if (!a || prefetched[a.getAttribute("href")] || a.classList.contains("active")) return;
    prefetched[a.getAttribute("href")] = 1;
    var l = document.createElement("link"); l.rel = "prefetch"; l.href = a.href; document.head.appendChild(l);
  }
  document.addEventListener("pointerover", prefetch);
  document.addEventListener("touchstart", prefetch, { passive: true });

  // ---------- boot ----------
  // Pages await `Vigiz.ready` before touching data. Without a session (and Supabase
  // configured) the visitor is sent to the sign-in page.
  V.ready = (async function () {
    if (document.readyState === "loading") await new Promise(function (r) { document.addEventListener("DOMContentLoaded", r); });
    if (V.sb) {
      var r = await V.sb.auth.getSession();
      V.session = r.data.session;
      if (!V.session) { location.replace("index.html"); return new Promise(function () {}); }
      V.sb.auth.onAuthStateChange(function (_e, s) { if (!s) location.replace("index.html"); });
      V.paint();
      await V.loadWorkspace();
    }
    V.paint();
    V.hide("#page-loading");
    V.show("#app");
    V.loadNotifications();
  })();
})();
