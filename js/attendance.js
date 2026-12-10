// Attendance page logic: take the daily register + generate PDF reports.
// All markup (filters, tables, row <template>s) is in attendance.html; this file only
// loads data from Supabase (shared client via common.js), fills templates and toggles `hidden`.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  var byId = function (id) { return document.getElementById(id); };

  var STATUSES = ["present", "absent", "late", "excused"];
  var LABEL = { present: "Present", absent: "Absent", late: "Late", excused: "Excused" };
  var todayStr = function () { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  var fullName = function (s) { return s.first_name + " " + s.last_name; };
  var className = function (c) { return c ? (c.name + " " + (c.stream || "")).trim() : ""; };
  var pct = function (n, d) { return d ? Math.round(n / d * 1000) / 10 : 0; };
  var sortStudents = function (a, b) { return fullName(a).localeCompare(fullName(b)); };

  // Present + late count as attended; absent + excused do not.
  function summarise(records) {
    var c = { present: 0, absent: 0, late: 0, excused: 0 };
    records.forEach(function (r) { c[r.status] += 1; });
    var total = records.length;
    return { present: c.present, absent: c.absent, late: c.late, excused: c.excused, total: total, rate: pct(c.present + c.late, total) };
  }

  await V.ready;
  var sb = V.sb, schoolId = V.schoolId;
  if (!sb || !schoolId) { byId("att-nowork").hidden = false; return; }
  byId("att-page").hidden = false;

  var classes = [];
  var R = { classId: null, date: todayStr(), students: [], marks: {}, existing: 0, dirty: false, busy: false, seq: 0 };
  var P = {
    type: "daily", classId: null, date: todayStr(), to: todayStr(), query: "", matches: [], student: null, report: null, busy: false, timer: null, seq: 0,
    from: (function () { var d = new Date(); d.setDate(d.getDate() - 29); return d.toISOString().slice(0, 10); })()
  };

  // ---------- shared helpers ----------
  function opt(value, text, selected) {
    var o = document.createElement("option");
    o.value = value; o.textContent = text; o.selected = !!selected;
    return o;
  }
  // Fill a Grade select + Stream select pair for the given class id.
  function fillPicker(gradeSel, streamSel, classId) {
    var levels = [];
    classes.forEach(function (c) { if (levels.indexOf(c.level) < 0) levels.push(c.level); });
    var cls = classes.filter(function (c) { return c.id === classId; })[0];
    var level = cls ? cls.level : levels[0];
    gradeSel.replaceChildren.apply(gradeSel, levels.map(function (l) { return opt(l, "Grade " + l, String(l) === String(level)); }));
    streamSel.replaceChildren.apply(streamSel, classes.filter(function (c) { return c.level === level; }).map(function (c) { return opt(c.id, c.stream, c.id === classId); }));
  }
  function pickedClass(gradeSel, streamSel, which) {
    if (which === "grade") {
      return classes.filter(function (c) { return String(c.level) === gradeSel.value; })[0].id;
    }
    return streamSel.value;
  }
  async function loadClassStudents(classId) {
    var r = await sb.from("student_enrollments")
      .select("students(id,admission_number,first_name,last_name,status)")
      .eq("school_id", schoolId).eq("class_id", classId).is("ended_on", null);
    if (r.error) throw r.error;
    return r.data.map(function (x) { return x.students; }).filter(function (s) { return s && s.status === "active"; }).sort(sortStudents);
  }

  // ---------- tabs ----------
  function setTab(tab) {
    V.$$("[data-tab]").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
    byId("att-register").hidden = tab !== "register" || !classes.length;
    byId("att-reports").hidden = tab !== "reports" || !classes.length;
  }
  V.$$("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { setTab(b.dataset.tab); }); });

  // ================= REGISTER =================
  var regGrade = byId("reg-grade"), regStream = byId("reg-stream"), regDate = byId("reg-date"), regBody = byId("reg-body");

  function saveDisabled() { return R.busy || !R.students.length || (!R.dirty && R.existing > 0); }
  function regStatusBits() {
    var c = summarise(Object.keys(R.marks).map(function (k) { return R.marks[k]; }));
    byId("reg-hint-existing").hidden = !R.existing;
    byId("reg-hint-new").hidden = !!R.existing;
    byId("reg-c-present").textContent = c.present; byId("reg-c-absent").textContent = c.absent;
    byId("reg-c-late").textContent = c.late; byId("reg-c-excused").textContent = c.excused;
    byId("reg-save").disabled = saveDisabled();
    byId("reg-save-update").hidden = !R.existing;
    byId("reg-save-new").hidden = !!R.existing;
    byId("reg-markall").disabled = R.busy || !R.students.length;
  }
  function paintRow(tr, id) {
    var m = R.marks[id];
    V.$$(".att-seg button", tr).forEach(function (b) { b.classList.toggle("on", b.dataset.status === m.status); });
  }
  function renderRegister() {
    fillPicker(regGrade, regStream, R.classId);
    regDate.value = R.date; regDate.max = todayStr();
    var rows = R.students.map(function (s, i) {
      var tr = V.clone("tpl-reg-row");
      tr.dataset.id = s.id;
      V.fill(tr, { num: i + 1, name: fullName(s), adm: s.admission_number });
      $(".att-note", tr).value = R.marks[s.id] ? R.marks[s.id].note : "";
      if (R.marks[s.id]) paintRow(tr, s.id);
      return tr;
    });
    regBody.replaceChildren.apply(regBody, rows);
    byId("reg-empty").hidden = R.busy || R.students.length > 0;
    regStatusBits();
  }

  async function loadRegister() {
    var token = ++R.seq;
    R.busy = true; regStatusBits();
    try {
      var list = await loadClassStudents(R.classId);
      var r = await sb.from("attendance").select("student_id,status,note")
        .eq("school_id", schoolId).eq("attendance_date", R.date).in("student_id", list.map(function (s) { return s.id; }));
      if (r.error) throw r.error;
      if (token !== R.seq) return;
      var by = {}; r.data.forEach(function (x) { by[x.student_id] = x; });
      R.students = list; R.existing = r.data.length; R.dirty = false; R.marks = {};
      list.forEach(function (s) { R.marks[s.id] = { status: (by[s.id] && by[s.id].status) || "present", note: (by[s.id] && by[s.id].note) || "" }; });
    } catch (err) {
      if (token === R.seq) V.notify(err.message || "Could not load the register.");
    } finally {
      if (token === R.seq) { R.busy = false; renderRegister(); }
    }
  }

  async function saveRegister() {
    R.busy = true; regStatusBits();
    var rows = R.students.map(function (s) {
      return {
        school_id: schoolId, student_id: s.id, class_id: R.classId, attendance_date: R.date,
        status: R.marks[s.id].status, note: R.marks[s.id].note.trim() || null, recorded_by: V.session && V.session.user.id
      };
    });
    var r = await sb.from("attendance").upsert(rows, { onConflict: "student_id,attendance_date" });
    R.busy = false;
    if (r.error) { V.notify(r.error.message); regStatusBits(); return; }
    R.dirty = false; R.existing = rows.length;
    V.notify("Attendance saved for " + rows.length + " students.");
    regStatusBits();
  }

  [regGrade, regStream].forEach(function (sel) {
    sel.addEventListener("change", function () { R.classId = pickedClass(regGrade, regStream, sel === regGrade ? "grade" : "stream"); renderRegister(); loadRegister(); });
  });
  regDate.addEventListener("change", function () { if (regDate.value) { R.date = regDate.value; loadRegister(); } else regDate.value = R.date; });
  byId("reg-markall").addEventListener("click", function () {
    Object.keys(R.marks).forEach(function (k) { R.marks[k].status = "present"; });
    R.dirty = true;
    V.$$("tr", regBody).forEach(function (tr) { paintRow(tr, tr.dataset.id); });
    regStatusBits();
  });
  byId("reg-save").addEventListener("click", saveRegister);
  regBody.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-status]");
    if (!b) return;
    var tr = b.closest("tr");
    R.marks[tr.dataset.id].status = b.dataset.status; R.dirty = true;
    paintRow(tr, tr.dataset.id); regStatusBits();
  });
  regBody.addEventListener("input", function (e) {
    if (!e.target.classList.contains("att-note")) return;
    R.marks[e.target.closest("tr").dataset.id].note = e.target.value; R.dirty = true;
    regStatusBits();
  });

  // ================= REPORTS =================
  var repType = byId("rep-type"), repGrade = byId("rep-grade"), repStream = byId("rep-stream");
  var repDate = byId("rep-date"), repFrom = byId("rep-from"), repTo = byId("rep-to");
  var repQuery = byId("rep-query"), repSuggest = byId("rep-suggest");

  function clearReport() { P.report = null; byId("rep-hint").hidden = true; byId("rep-preview").hidden = true; byId("rep-download").disabled = true; }
  function renderReportControls() {
    var t = P.type;
    V.$$("[data-class-field]").forEach(function (n) { n.hidden = t === "student"; });
    byId("rep-date-field").hidden = t !== "daily";
    byId("rep-from-field").hidden = t === "daily";
    byId("rep-to-field").hidden = t === "daily";
    byId("rep-student-field").hidden = t !== "student";
    if (t !== "student") fillPicker(repGrade, repStream, P.classId);
    repType.value = t; repDate.value = P.date; repDate.max = todayStr();
    repFrom.value = P.from; repTo.value = P.to; repTo.max = todayStr();
    byId("rep-picked").hidden = !P.student;
    repQuery.hidden = !!P.student;
    if (P.student) byId("rep-picked-name").textContent = fullName(P.student) + " (" + P.student.admission_number + ")";
    renderSuggest();
  }
  function renderSuggest() {
    repSuggest.replaceChildren.apply(repSuggest, P.matches.map(function (s) {
      var b = V.clone("tpl-suggest");
      b.dataset.id = s.id; b.textContent = fullName(s) + " · " + s.admission_number;
      return b;
    }));
    repSuggest.hidden = !P.matches.length || !!P.student;
  }

  repType.addEventListener("change", function () { P.type = repType.value; clearReport(); renderReportControls(); });
  [repGrade, repStream].forEach(function (sel) {
    sel.addEventListener("change", function () { P.classId = pickedClass(repGrade, repStream, sel === repGrade ? "grade" : "stream"); clearReport(); renderReportControls(); });
  });
  repDate.addEventListener("change", function () { if (repDate.value) { P.date = repDate.value; clearReport(); } else repDate.value = P.date; });
  repFrom.addEventListener("change", function () { P.from = repFrom.value; clearReport(); });
  repTo.addEventListener("change", function () { P.to = repTo.value; clearReport(); });

  repQuery.addEventListener("input", function () {
    P.query = repQuery.value;
    clearTimeout(P.timer);
    if (P.type !== "student" || P.query.trim().length < 2) { P.matches = []; renderSuggest(); return; }
    var q = P.query.trim().replace(/[%,()]/g, "");
    P.timer = setTimeout(async function () {
      var r = await sb.from("students").select("id,admission_number,first_name,last_name")
        .eq("school_id", schoolId)
        .or("first_name.ilike.%" + q + "%,last_name.ilike.%" + q + "%,admission_number.ilike.%" + q + "%")
        .order("first_name").limit(8);
      P.matches = r.data || [];
      renderSuggest();
    }, 250);
  });
  repSuggest.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    e.preventDefault();
    P.student = P.matches.filter(function (s) { return String(s.id) === b.dataset.id; })[0];
    P.matches = []; clearReport(); renderReportControls();
  });
  byId("rep-unpick").addEventListener("click", function (e) {
    e.preventDefault();
    P.student = null; P.query = ""; P.matches = []; repQuery.value = ""; clearReport(); renderReportControls(); repQuery.focus();
  });

  async function buildReport() {
    var token = ++P.seq, btn = byId("rep-build");
    P.busy = true; btn.disabled = true; $("[data-idle]", btn).hidden = true; $("[data-busy]", btn).hidden = false;
    try {
      var students, r, by;
      if (P.type === "daily") {
        students = await loadClassStudents(P.classId);
        r = await sb.from("attendance").select("student_id,status,note").eq("school_id", schoolId).eq("attendance_date", P.date).eq("class_id", P.classId);
        if (r.error) throw r.error;
        by = {}; r.data.forEach(function (x) { by[x.student_id] = x; });
        P.report = { type: "daily", rows: students.map(function (s) { return { s: s, status: (by[s.id] && by[s.id].status) || null, note: (by[s.id] && by[s.id].note) || "" }; }), summary: summarise(r.data) };
      } else if (P.type === "summary") {
        if (P.from > P.to) throw new Error("'From' date must be before 'To' date.");
        students = await loadClassStudents(P.classId);
        r = await sb.from("attendance").select("student_id,attendance_date,status").eq("school_id", schoolId).eq("class_id", P.classId).gte("attendance_date", P.from).lte("attendance_date", P.to).limit(10000);
        if (r.error) throw r.error;
        var data = r.data, days = {};
        data.forEach(function (x) { days[x.attendance_date] = 1; });
        P.report = {
          type: "summary", days: Object.keys(days).length, summary: summarise(data),
          rows: students.map(function (s) { return Object.assign({ s: s }, summarise(data.filter(function (x) { return x.student_id === s.id; }))); })
        };
      } else {
        if (!P.student) throw new Error("Search and pick a student first.");
        if (P.from > P.to) throw new Error("'From' date must be before 'To' date.");
        r = await sb.from("attendance").select("attendance_date,status,note,classes(name,stream)").eq("school_id", schoolId).eq("student_id", P.student.id).gte("attendance_date", P.from).lte("attendance_date", P.to).order("attendance_date");
        if (r.error) throw r.error;
        P.report = { type: "student", rows: r.data, summary: summarise(r.data) };
      }
      if (token === P.seq) renderPreview();
    } catch (err) {
      V.notify(err.message || "Could not build the report.");
    } finally {
      P.busy = false; btn.disabled = false; $("[data-idle]", btn).hidden = false; $("[data-busy]", btn).hidden = true;
    }
  }

  function fillRows(tableId, tplId, rows, mapper) {
    var body = $("tbody", byId(tableId));
    body.replaceChildren.apply(body, rows.map(function (x) { return V.fill(V.clone(tplId), mapper(x)); }));
  }
  function renderPreview() {
    var r = P.report, s = r.summary;
    byId("rep-rows").textContent = r.rows.length;
    byId("rep-p").textContent = s.present; byId("rep-l").textContent = s.late;
    byId("rep-a").textContent = s.absent; byId("rep-e").textContent = s.excused;
    byId("rep-rate").hidden = !s.total; byId("rep-rate-val").textContent = s.rate;
    byId("rep-none").hidden = !!s.total;
    byId("rep-hint").hidden = false; byId("rep-preview").hidden = false;
    ["daily", "summary", "student"].forEach(function (t) { byId("rep-t-" + t).hidden = r.type !== t; });
    if (r.type === "daily") fillRows("rep-t-daily", "tpl-rep-daily", r.rows, function (x) {
      return { name: fullName(x.s), adm: x.s.admission_number, status: x.status ? LABEL[x.status] : "Not recorded", note: x.note };
    });
    else if (r.type === "summary") fillRows("rep-t-summary", "tpl-rep-summary", r.rows, function (x) {
      return { name: fullName(x.s), present: x.present, late: x.late, absent: x.absent, excused: x.excused, rate: x.total ? x.rate + "%" : "—" };
    });
    else fillRows("rep-t-student", "tpl-rep-student", r.rows, function (x) {
      return { date: x.attendance_date, class: className(x.classes), status: LABEL[x.status], note: x.note || "" };
    });
    byId("rep-download").disabled = !r.rows.length;
  }
  byId("rep-build").addEventListener("click", buildReport);

  // ---------- PDF ----------
  function newPdf(schoolName, title, subtitle) {
    var doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    doc.setFont("helvetica", "bold").setFontSize(16).text(schoolName, 40, 46);
    doc.setFontSize(12).text(title, 40, 66);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(100);
    doc.text(subtitle, 40, 82);
    doc.text("Generated " + new Date().toLocaleString(), 555, 46, { align: "right" });
    doc.setTextColor(0);
    return doc;
  }
  function footerPages(doc) {
    var n = doc.getNumberOfPages();
    for (var i = 1; i <= n; i++) { doc.setPage(i).setFontSize(8).setTextColor(130); doc.text("Page " + i + " of " + n, 555, 820, { align: "right" }); }
  }
  function table(doc, opts) {
    var o = Object.assign({ headStyles: { fillColor: [38, 70, 160] }, styles: { fontSize: 9 }, margin: { left: 40, right: 40 }, startY: 98 }, opts);
    if (typeof window.autoTable === "function") window.autoTable(doc, o); else doc.autoTable(o);
  }
  function downloadPdf() {
    if (!window.jspdf) return V.notify("PDF library failed to load. Check your internet connection.");
    var r = P.report, doc, name, s = r.summary, sn = V.schoolName;
    var cls = classes.filter(function (c) { return c.id === P.classId; })[0];
    if (r.type === "daily") {
      doc = newPdf(sn, "Daily Class Register", className(cls) + " · " + P.date);
      table(doc, { head: [["#", "Student", "Adm No.", "Status", "Note"]],
        body: r.rows.map(function (x, i) { return [i + 1, fullName(x.s), x.s.admission_number, x.status ? LABEL[x.status] : "Not recorded", x.note]; }) });
      doc.setFontSize(9).text("Present " + s.present + " · Absent " + s.absent + " · Late " + s.late + " · Excused " + s.excused + " · Rate " + s.rate + "%", 40, doc.lastAutoTable.finalY + 20);
      name = "register-" + className(cls).replace(/\s+/g, "-") + "-" + P.date;
    } else if (r.type === "summary") {
      doc = newPdf(sn, "Class Attendance Summary", className(cls) + " · " + P.from + " to " + P.to + " · " + r.days + " school day(s) recorded");
      table(doc, { head: [["#", "Student", "Adm No.", "Present", "Late", "Absent", "Excused", "Attendance %"]],
        body: r.rows.map(function (x, i) { return [i + 1, fullName(x.s), x.s.admission_number, x.present, x.late, x.absent, x.excused, x.total ? x.rate + "%" : "—"]; }),
        foot: [["", "Class total", "", s.present, s.late, s.absent, s.excused, s.total ? s.rate + "%" : "—"]],
        footStyles: { fillColor: [235, 238, 245], textColor: 20 } });
      doc.setFontSize(8).setTextColor(110).text("Attendance % counts Present and Late as attended; Absent and Excused as not attended.", 40, doc.lastAutoTable.finalY + 18);
      name = "summary-" + className(cls).replace(/\s+/g, "-") + "-" + P.from + "_" + P.to;
    } else {
      doc = newPdf(sn, "Student Attendance Report", fullName(P.student) + " (" + P.student.admission_number + ") · " + P.from + " to " + P.to);
      table(doc, { head: [["Date", "Class", "Status", "Note"]],
        body: r.rows.map(function (x) { return [x.attendance_date, className(x.classes), LABEL[x.status], x.note || ""]; }) });
      doc.setFontSize(9).setTextColor(0).text("Days recorded " + s.total + " · Present " + s.present + " · Late " + s.late + " · Absent " + s.absent + " · Excused " + s.excused + " · Attendance " + (s.total ? s.rate + "%" : "—"), 40, doc.lastAutoTable.finalY + 20);
      name = "student-" + P.student.admission_number + "-" + P.from + "_" + P.to;
    }
    footerPages(doc);
    doc.save(name + ".pdf");
  }
  byId("rep-download").addEventListener("click", downloadPdf);

  // ---------- boot: load classes ----------
  var cr = await sb.from("classes").select("id,name,stream,level").eq("school_id", schoolId).order("level").order("stream");
  if (cr.error) V.notify(cr.error.message);
  classes = cr.data || [];
  byId("att-loading").hidden = true;
  if (!classes.length) { byId("att-noclasses").hidden = false; return; }
  R.classId = P.classId = classes[0].id;
  setTab("register");
  renderReportControls();
  renderRegister();
  loadRegister();
})();
