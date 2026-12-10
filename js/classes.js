// Classes page: lists every class registered for the school (table `classes`) with its
// current enrolment count (`student_enrollments` rows that haven't ended). Clicking a class opens its detail view:
// performance (marks), class teacher reviews (`class_reviews`) and student positions. Markup is in classes.html.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  var classes = [], counts = {}, avgs = {}, search = "";

  function teacher(c) { return c.staff ? ((c.staff.title ? c.staff.title + " " : "") + c.staff.full_name) : "Not assigned"; }
  function label(c) { return (c.name + " " + (c.stream || "")).trim(); }

  function render() {
    var q = search.toLowerCase();
    var list = classes.filter(function (c) { return (label(c) + " " + teacher(c)).toLowerCase().indexOf(q) >= 0; });
    var body = $("#classes-body");
    body.replaceChildren.apply(body, list.map(function (c) {
      var tr = V.clone("tpl-class-row");
      tr.addEventListener("click", function () { location.hash = "class=" + c.id; });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter") location.hash = "class=" + c.id; });
      V.fill(tr, { name: label(c), level: c.level == null ? "—" : "Grade " + c.level, stream: c.stream || "—", teacher: teacher(c), students: counts[c.id] || 0, avg: avgs[c.id] == null ? "—" : avgs[c.id] + "%" });
      return tr;
    }));
    $("#class-result-count").textContent = list.length + " results";
    $("#classes-empty").hidden = list.length > 0;
  }


  // ---------- class detail ----------
  var pct1 = function (n) { return (Math.round(n * 10) / 10) + "%"; };
  var detailId = null;

  function showList() {
    detailId = null;
    $("#class-detail").hidden = true;
    $("#class-list").classList.remove("away");
  }

  async function openClass(id) {
    var c = classes.filter(function (x) { return x.id === id; })[0];
    if (!c) { showList(); return; }
    detailId = id;
    $("#class-list").classList.add("away");
    $("#class-detail").hidden = false;
    window.scrollTo(0, 0);
    $("#cd-name").textContent = label(c);
    $("#cd-teacher").textContent = teacher(c);
    $("#cd-students").textContent = counts[c.id] || 0;
    ["#cd-average", "#cd-pass", "#cd-attendance"].forEach(function (k) { $(k).textContent = "—"; });

    var since = new Date(); since.setDate(since.getDate() - 30);
    var iso = since.getFullYear() + "-" + String(since.getMonth() + 1).padStart(2, "0") + "-" + String(since.getDate()).padStart(2, "0");
    var res = await Promise.all([
      V.sb.from("student_enrollments").select("students(id,first_name,last_name,admission_number)").eq("class_id", id).is("ended_on", null).limit(2000),
      V.sb.from("exam_subjects").select("id,max_score,subjects(name),exams(max_score)").eq("class_id", id).limit(2000),
      V.sb.from("attendance").select("status").eq("class_id", id).gte("attendance_date", iso).limit(20000),
      V.sb.from("class_reviews").select("id,author_name,body,rating,created_by,created_at").eq("class_id", id).order("created_at", { ascending: false }).limit(100)
    ]);
    if (detailId !== id) return; // user moved on while loading
    var roster = (res[0].data || []).map(function (r) { return r.students; }).filter(Boolean);
    var subjects = res[1].data || [];
    var att = res[2].data || [];

    // marks for this class's exam subjects
    var marks = [];
    if (subjects.length) {
      var mr = await V.sb.from("marks").select("exam_subject_id,student_id,score").in("exam_subject_id", subjects.map(function (x) { return x.id; })).limit(20000);
      marks = mr.data || [];
    }
    if (detailId !== id) return;
    var es = {};
    subjects.forEach(function (x) { es[x.id] = { max: Number(x.max_score || (x.exams && x.exams.max_score) || 100), name: x.subjects ? x.subjects.name : "Subject" }; });
    var per = {}, perSubject = {}, all = [];
    marks.forEach(function (m) {
      var meta = es[m.exam_subject_id];
      if (!meta || m.score == null || !meta.max) return;
      var p = (Number(m.score) / meta.max) * 100;
      all.push(p);
      var st = per[m.student_id] || (per[m.student_id] = { sum: 0, n: 0, total: 0 });
      st.sum += p; st.n++; st.total += Number(m.score);
      var sj = perSubject[meta.name] || (perSubject[meta.name] = { sum: 0, n: 0 });
      sj.sum += p; sj.n++;
    });

    // KPIs
    if (all.length) {
      $("#cd-average").textContent = pct1(all.reduce(function (a, b) { return a + b; }, 0) / all.length);
      $("#cd-pass").textContent = Math.round((all.filter(function (p) { return p >= 50; }).length / all.length) * 100) + "%";
    }
    if (att.length) {
      var here = att.filter(function (a) { return a.status === "present" || a.status === "late"; }).length;
      $("#cd-attendance").textContent = Math.round((here / att.length) * 100) + "%";
    }

    // subject bars
    var names = Object.keys(perSubject).sort();
    var ul = $("#cd-subjects");
    ul.replaceChildren.apply(ul, names.map(function (n) {
      var avg = perSubject[n].sum / perSubject[n].n, li = V.clone("tpl-subject-bar");
      V.fill(li, { name: n, pct: pct1(avg) });
      li.querySelector('[data-f="bar"]').style.width = Math.min(100, avg) + "%";
      return li;
    }));
    $("#cd-perf-empty").hidden = names.length > 0;

    // positions (ties share a position)
    var ranked = roster.map(function (st) {
      var m = per[st.id];
      return { st: st, avg: m ? m.sum / m.n : null, total: m ? m.total : null, n: m ? m.n : 0 };
    }).sort(function (a, b) {
      if (a.avg === null && b.avg === null) return (a.st.last_name || "").localeCompare(b.st.last_name || "");
      if (a.avg === null) return 1; if (b.avg === null) return -1;
      return b.avg - a.avg;
    });
    var pos = 0, prev = null;
    var tb = $("#cd-positions");
    tb.replaceChildren.apply(tb, ranked.map(function (r, i) {
      if (r.avg !== null && (prev === null || Math.round(r.avg * 100) !== Math.round(prev * 100))) pos = i + 1;
      if (r.avg !== null) prev = r.avg;
      var tr = V.clone("tpl-position-row");
      tr.addEventListener("click", function () { openPerf(r.st); });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter") openPerf(r.st); });
      V.fill(tr, { pos: r.avg === null ? "—" : pos, name: (r.st.first_name + " " + r.st.last_name).trim(), adm: r.st.admission_number || "—", avg: r.avg === null ? "—" : pct1(r.avg), total: r.total === null ? "—" : r.total, exams: r.n });
      return tr;
    }));
    $("#cd-positions-empty").hidden = ranked.length > 0;

    renderReviews(res[3].data || []);
  }

  // ---------- stream ranking: every stream of the open class's grade, best average first ----------
  function openRanking() {
    var cur = classes.filter(function (x) { return x.id === detailId; })[0];
    if (!cur) return;
    var peers = classes.filter(function (x) { return x.level === cur.level; }).sort(function (a, b) {
      var A = avgs[a.id], B = avgs[b.id];
      if (A == null && B == null) return (a.stream || "").localeCompare(b.stream || "");
      if (A == null) return 1; if (B == null) return -1;
      return B - A;
    });
    $("#rank-title").textContent = (cur.level == null ? cur.name : "Grade " + cur.level) + " stream ranking";
    $("#rank-sub").textContent = peers.length + " streams, ranked by average mark";
    var pos = 0, prev = null, tb = $("#rank-body");
    tb.replaceChildren.apply(tb, peers.map(function (c, i) {
      var a = avgs[c.id];
      if (a != null && a !== prev) pos = i + 1;
      if (a != null) prev = a;
      var tr = V.clone("tpl-rank-row");
      if (c.id === cur.id) tr.style.background = "#eef1ff";
      V.fill(tr, { pos: a == null ? "—" : pos, stream: (c.stream || c.name) + (c.id === cur.id ? " (this class)" : ""), teacher: teacher(c), students: counts[c.id] || 0, avg: a == null ? "—" : a + "%" });
      return tr;
    }));
    $("#rank-empty").hidden = peers.length > 0;
    $("#rank-modal").hidden = false;
  }
  $("#stream-rank-btn").addEventListener("click", openRanking);
  $("#rank-close").addEventListener("click", function () { $("#rank-modal").hidden = true; });
  $("#rank-modal").addEventListener("click", function (e) { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });

  // ---------- student performance (opened from the positions table) ----------
  var perfStudent = null;
  function openPerf(st) {
    perfStudent = st;
    $("#perf-name").textContent = (st.first_name + " " + st.last_name).trim();
    $("#perf-sub").textContent = st.admission_number || "";
    $("#perf-modal").hidden = false;
    V.loadStudentPerformance(st, function () { return perfStudent === st; });
  }
  function closePerf() { perfStudent = null; $("#perf-modal").hidden = true; }
  $("#perf-close").addEventListener("click", closePerf);
  $("#perf-modal").addEventListener("click", function (e) { if (e.target === e.currentTarget) closePerf(); });

  // ---------- reviews ----------
  var canReview = function () { return V.role === "school_admin" || V.role === "teacher"; };
  function renderReviews(list) {
    var ul = $("#cd-reviews");
    ul.replaceChildren.apply(ul, list.map(function (r) {
      var li = V.clone("tpl-review");
      V.fill(li, { author: r.author_name, body: r.body, stars: r.rating ? "★".repeat(r.rating) + "☆".repeat(5 - r.rating) : "", date: new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) });
      var uid = V.session && V.session.user && V.session.user.id;
      var del = li.querySelector('[data-f="del"]');
      if (V.role === "school_admin" || r.created_by === uid) {
        del.hidden = false;
        del.addEventListener("click", async function () {
          if (!window.confirm("Delete this review?")) return;
          var d = await V.sb.from("class_reviews").delete().eq("id", r.id).select("id");
          if (d.error || !d.data.length) { V.notify(d.error ? d.error.message : "You cannot delete this review"); return; }
          renderReviews(list.filter(function (x) { return x.id !== r.id; }));
        });
      }
      return li;
    }));
    $("#cd-reviews-empty").hidden = list.length > 0;
    var form = $("#review-form");
    form.hidden = !canReview();
    form.onsubmit = async function (e) {
      e.preventDefault();
      var body = form.elements.body.value.trim();
      if (!body || !detailId) return;
      var meta = V.session.user.user_metadata || {};
      var author = meta.full_name || (V.session.user.email || "Staff").split("@")[0];
      var rating = form.elements.rating.value;
      var ins = await V.sb.from("class_reviews").insert({ school_id: V.schoolId, class_id: detailId, author_name: author, body: body, rating: rating ? +rating : null }).select("id,author_name,body,rating,created_by,created_at").single();
      if (ins.error) { V.notify(ins.error.message); return; }
      form.reset();
      renderReviews([ins.data].concat(list));
      V.notify("Review added");
    };
  }

  function route() {
    var m = /^#class=(.+)$/.exec(location.hash);
    if (m) openClass(m[1]); else showList();
  }
  $("#class-back").addEventListener("click", function () { location.hash = ""; });
  window.addEventListener("hashchange", route);

  await V.ready;
  if (!V.sb || !V.schoolId) return;

  var cr = await V.sb.from("classes").select("id,name,stream,level,staff:class_teacher_id(title,full_name)").eq("school_id", V.schoolId).order("level").order("stream");
  if (cr.error) { V.notify(cr.error.message); return; }
  classes = cr.data || [];

  var er = await V.sb.from("student_enrollments").select("class_id").eq("school_id", V.schoolId).is("ended_on", null).limit(10000);
  if (!er.error) (er.data || []).forEach(function (r) { counts[r.class_id] = (counts[r.class_id] || 0) + 1; });

  var ar = await V.sb.rpc("class_mark_averages", { p_school_id: V.schoolId });
  if (ar.error) console.warn("Could not load class averages:", ar.error.message);
  (ar.data || []).forEach(function (r) { avgs[r.class_id] = Number(r.average); });

  var levels = [];
  classes.forEach(function (c) { if (levels.indexOf(c.level) < 0) levels.push(c.level); });
  $("#classes-total").textContent = classes.length;
  $("#classes-levels").textContent = levels.length;
  render();
  $("#class-search").addEventListener("input", function (e) { search = e.target.value; render(); });
  route();
})();
