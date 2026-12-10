// Examinations page: exam sessions (table `exams` + `exam_subjects` = one paper per class x subject),
// and mark entry (table `marks`). Admins create exams and can view marks; ONLY teachers (role "teacher")
// can enter or change marks. RLS enforces both on the server. Markup is in examinations.html.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  if (!$("#exam-list")) return;

  var exams = [], classes = [], subjects = [], current = null, papers = [];
  var isAdmin = false, isTeacher = false, myStaffId = null;
  var label = function (c) { return (c.name + " " + (c.stream || "")).trim(); };
  var fmtDate = function (d) { return d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""; };
  function datesOf(e) { return e.starts_on ? fmtDate(e.starts_on) + (e.ends_on ? " – " + fmtDate(e.ends_on) : "") : "—"; }

  // ---------- list ----------
  async function loadExams() {
    var r = await V.sb.from("exams").select("id,name,exam_type,starts_on,ends_on,max_score,exam_subjects(id,class_id,subject_id)")
      .eq("school_id", V.schoolId).order("created_at", { ascending: false });
    if (r.error) { V.notify(r.error.message); return; }
    exams = r.data || [];
    $("#exams-total").textContent = exams.length;
    var body = $("#exams-body");
    body.replaceChildren.apply(body, exams.map(function (e) {
      var tr = V.clone("tpl-exam-row");
      V.fill(tr, { name: e.name, type: e.exam_type || "—", dates: datesOf(e), max: e.max_score, papers: (e.exam_subjects || []).length });
      tr.addEventListener("click", function () { location.hash = "exam=" + e.id; });
      tr.addEventListener("keydown", function (ev) { if (ev.key === "Enter") location.hash = "exam=" + e.id; });
      return tr;
    }));
    $("#exams-empty").hidden = exams.length > 0;
    $("#exams-empty-hint").hidden = !isAdmin;
  }

  // ---------- detail / mark entry ----------
  function showList() {
    current = null;
    $("#exam-detail").hidden = true;
    $("#exam-list").classList.remove("away");
  }
  function option(value, text) { var o = document.createElement("option"); o.value = value; o.textContent = text; return o; }

  function openExam(id) {
    var e = exams.filter(function (x) { return x.id === id; })[0];
    if (!e) { showList(); return; }
    current = e; papers = e.exam_subjects || [];
    $("#exam-list").classList.add("away");
    $("#exam-detail").hidden = false;
    window.scrollTo(0, 0);
    $("#ed-name").textContent = e.name;
    $("#ed-meta").textContent = (e.exam_type || "Exam") + " · " + datesOf(e);
    $("#ed-max").textContent = e.max_score;
    $("#ed-delete").hidden = !isAdmin;
    $("#ed-readonly").hidden = isTeacher;
    $("#ed-save").hidden = !isTeacher;

    var clsIds = [];
    papers.forEach(function (p) { if (clsIds.indexOf(p.class_id) < 0) clsIds.push(p.class_id); });
    var cls = classes.filter(function (c) { return clsIds.indexOf(c.id) >= 0; });
    var sel = $("#ed-class");
    sel.replaceChildren.apply(sel, cls.map(function (c) { return option(c.id, label(c)); }));
    fillSubjects();
  }
  function fillSubjects() {
    var cid = $("#ed-class").value;
    var ids = papers.filter(function (p) { return p.class_id === cid; }).map(function (p) { return p.subject_id; });
    var subs = subjects.filter(function (s) { return ids.indexOf(s.id) >= 0; });
    var sel = $("#ed-subject");
    sel.replaceChildren.apply(sel, subs.map(function (s) { return option(s.id, s.name); }));
    loadSheet();
  }

  var sheetPaper = null, rows = [];
  async function loadSheet() {
    var cid = $("#ed-class").value, sid = $("#ed-subject").value;
    sheetPaper = papers.filter(function (p) { return p.class_id === cid && p.subject_id === sid; })[0] || null;
    var body = $("#ed-body");
    rows = [];
    if (!sheetPaper) { body.replaceChildren(); $("#ed-empty").hidden = false; stats(); return; }
    var paperId = sheetPaper.id;
    var res = await Promise.all([
      V.sb.from("student_enrollments").select("students(id,first_name,last_name,admission_number)").eq("class_id", cid).is("ended_on", null).limit(2000),
      V.sb.from("marks").select("student_id,score,comment").eq("exam_subject_id", paperId).limit(5000)
    ]);
    if (!sheetPaper || sheetPaper.id !== paperId) return;
    var roster = (res[0].data || []).map(function (r) { return r.students; }).filter(Boolean)
      .sort(function (a, b) { return (a.last_name + a.first_name).localeCompare(b.last_name + b.first_name); });
    var saved = {};
    (res[1].data || []).forEach(function (m) { saved[m.student_id] = m; });
    body.replaceChildren.apply(body, roster.map(function (st) {
      var tr = V.clone("tpl-mark-row");
      V.fill(tr, { name: (st.first_name + " " + st.last_name).trim(), adm: st.admission_number || "—" });
      var score = tr.querySelector(".mark-input"), comment = tr.querySelector(".mark-comment"), m = saved[st.id];
      score.max = current.max_score;
      score.value = m && m.score != null ? m.score : "";
      comment.value = m && m.comment ? m.comment : "";
      score.disabled = comment.disabled = !isTeacher;
      score.addEventListener("input", stats);
      rows.push({ id: st.id, score: score, comment: comment, saved: !!m });
      return tr;
    }));
    $("#ed-empty").hidden = roster.length > 0;
    stats();
  }

  function stats() {
    var vals = rows.map(function (r) { return r.score.value === "" ? null : Number(r.score.value); }).filter(function (v) { return v !== null && !isNaN(v); });
    $("#ed-entered").textContent = vals.length + "/" + rows.length;
    $("#ed-average").textContent = vals.length && current ? (Math.round((vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) * 10) / 10) + " / " + current.max_score : "—";
  }

  $("#ed-class").addEventListener("change", fillSubjects);
  $("#ed-subject").addEventListener("change", loadSheet);

  $("#ed-save").addEventListener("click", async function () {
    if (!isTeacher || !sheetPaper) return;
    var out = [], max = Number(current.max_score);
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], raw = r.score.value;
      if (raw === "") continue;
      var v = Number(raw);
      if (isNaN(v) || v < 0 || v > max) { V.notify("Scores must be between 0 and " + max); r.score.focus(); return; }
      out.push({ school_id: V.schoolId, exam_subject_id: sheetPaper.id, student_id: r.id, score: v, comment: r.comment.value.trim() || null, teacher_id: myStaffId, entered_at: new Date().toISOString() });
    }
    if (!out.length) { V.notify("Enter at least one score"); return; }
    var btn = $("#ed-save"); btn.disabled = true;
    var res = await V.sb.from("marks").upsert(out, { onConflict: "exam_subject_id,student_id" });
    btn.disabled = false;
    if (res.error) { V.notify(res.error.message); return; }
    V.notify(out.length + " marks saved");
  });

  $("#ed-delete").addEventListener("click", async function () {
    if (!isAdmin || !current || !window.confirm('Delete "' + current.name + '" and all its marks? This cannot be undone.')) return;
    var d = await V.sb.from("exams").delete().eq("id", current.id).select("id");
    if (d.error || !d.data.length) { V.notify(d.error ? d.error.message : "You cannot delete this exam"); return; }
    location.hash = ""; await loadExams(); V.notify("Exam deleted");
  });

  // ---------- create exam (admins) ----------
  function checks(root, items) {
    root.replaceChildren.apply(root, items.map(function (it) {
      var l = V.clone("tpl-check");
      l.querySelector("input").value = it.id; l.querySelector("input").checked = !!it.on;
      V.fill(l, { label: it.label });
      return l;
    }));
  }
  function picked(root) { return Array.prototype.map.call(root.querySelectorAll("input:checked"), function (i) { return i.value; }); }

  function setupCreate() {
    if (!isAdmin) return;
    var btn = $("#create-exam-btn"), modal = $("#exam-modal"), form = $("#exam-form");
    btn.hidden = false;
    btn.addEventListener("click", function () {
      checks($("#exam-classes"), classes.map(function (c) { return { id: c.id, label: label(c), on: true }; }));
      checks($("#exam-subjects"), subjects.map(function (s) { return { id: s.id, label: s.name, on: true }; }));
      modal.hidden = false; form.elements.name.focus();
    });
    var close = function () { modal.hidden = true; form.reset(); };
    modal.addEventListener("click", function (e) {
      if (e.target === modal || e.target.closest("[data-exam-close]")) close();
      var t = e.target.closest("[data-toggle]");
      if (t) { var boxes = $(t.dataset.toggle).querySelectorAll("input"), all = Array.prototype.every.call(boxes, function (b) { return b.checked; }); Array.prototype.forEach.call(boxes, function (b) { b.checked = !all; }); }
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = form.elements, cl = picked($("#exam-classes")), sb = picked($("#exam-subjects")), max = Number(f.max.value);
      if (!cl.length || !sb.length) { V.notify("Pick at least one class and one subject"); return; }
      if (f.starts.value && f.ends.value && f.ends.value < f.starts.value) { V.notify("End date must be on or after the start date"); return; }
      var submit = form.querySelector("[data-submit]");
      submit.disabled = true; $("[data-idle]", submit).hidden = true; $("[data-busy]", submit).hidden = false;
      try {
        var yr = await V.sb.from("academic_years").select("id").eq("school_id", V.schoolId).order("is_current", { ascending: false }).limit(1);
        if (yr.error || !yr.data.length) { V.notify("Create an academic year first"); return; }
        var ex = await V.sb.from("exams").insert({ school_id: V.schoolId, academic_year_id: yr.data[0].id, name: f.name.value.trim(), exam_type: f.type.value, starts_on: f.starts.value || null, ends_on: f.ends.value || null, max_score: max }).select("id").single();
        if (ex.error) { V.notify(ex.error.message); return; }
        var papersRows = [];
        cl.forEach(function (c) { sb.forEach(function (s) { papersRows.push({ school_id: V.schoolId, exam_id: ex.data.id, class_id: c, subject_id: s, max_score: max }); }); });
        var ps = await V.sb.from("exam_subjects").insert(papersRows);
        if (ps.error) {
          await V.sb.from("exams").delete().eq("id", ex.data.id); // roll back the empty exam
          V.notify(ps.error.message); return;
        }
        close(); await loadExams(); V.notify("Exam created with " + papersRows.length + " papers");
      } finally {
        submit.disabled = false; $("[data-idle]", submit).hidden = false; $("[data-busy]", submit).hidden = true;
      }
    });
  }

  function route() {
    var m = /^#exam=(.+)$/.exec(location.hash);
    if (m) openExam(m[1]); else showList();
  }
  $("#exam-back").addEventListener("click", function () { location.hash = ""; });
  window.addEventListener("hashchange", route);

  await V.ready;
  if (!V.sb || !V.schoolId) return;
  isAdmin = V.role === "school_admin";
  isTeacher = V.role === "teacher";

  var res = await Promise.all([
    V.sb.from("classes").select("id,name,stream,level").eq("school_id", V.schoolId).order("level").order("stream"),
    V.sb.from("subjects").select("id,name").eq("school_id", V.schoolId).order("name")
  ]);
  classes = res[0].data || []; subjects = res[1].data || [];
  if (isTeacher) {
    var me = await V.sb.from("staff").select("id").eq("school_id", V.schoolId).eq("user_id", V.session.user.id).limit(1);
    myStaffId = me.data && me.data[0] ? me.data[0].id : null;
  }
  await loadExams();
  setupCreate();
  route();
})();
