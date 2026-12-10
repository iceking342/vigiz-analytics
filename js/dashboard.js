// Dashboard + Analytics pages: fills the student overview, total-students stat and the chart.
(async function () {
  "use strict";
  var V = window.Vigiz;
  var trend = [
    { term: "Term 1", score: 64, attendance: 89 }, { term: "Term 2", score: 69, attendance: 91 },
    { term: "Term 3", score: 72, attendance: 93 }, { term: "Term 1", score: 75, attendance: 94 },
    { term: "Term 2", score: 79, attendance: 96 }, { term: "Term 3", score: 82, attendance: 95 }
  ];

  function renderStudents() {
    var list = V.students.filter(V.matchesFilters);
    V.$$('[data-bind="studentCount"]').forEach(function (n) { n.textContent = list.length.toLocaleString(); });
    var body = V.$("#overview-body");
    body.replaceChildren.apply(body, list.slice(0, 5).map(function (s, i) { return V.studentRow("tpl-overview-row", s, i); }));
    V.$("#overview-empty").hidden = list.length > 0;
  }
  function chart() { window.drawTrendChart(document.getElementById("trend-chart"), trend); }

  async function classAverages() {
    var list = V.$("#class-avg-list");
    if (!V.sb || !V.schoolId) { V.$("#class-avg-panel").hidden = true; return; }
    var r = await V.sb.rpc("class_mark_averages", { p_school_id: V.schoolId });
    if (r.error) { console.warn("Could not load class averages:", r.error.message); V.$("#class-avg-panel").hidden = true; return; }
    var rows = r.data || [], sum = 0, n = 0;
    list.replaceChildren.apply(list, rows.map(function (c) {
      var pct = Number(c.average), li = V.clone("tpl-class-avg");
      sum += pct * Number(c.marks_count); n += Number(c.marks_count);
      V.fill(li, { label: (c.name + (c.stream ? " " + c.stream : "")).trim(), pct: pct + "%" });
      li.querySelector('[data-f="bar"]').style.width = Math.min(100, pct) + "%";
      return li;
    }));
    V.$("#class-avg-empty").hidden = rows.length > 0;
    V.$("#class-avg-overall").textContent = n ? "Overall " + (Math.round((sum / n) * 10) / 10) + "%" : "—";
  }

  await V.ready;
  classAverages();
  V.initFilters();
  renderStudents();
  chart();
  document.addEventListener("students:changed", renderStudents);
  document.addEventListener("filters:changed", renderStudents);
  var t;
  window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(chart, 120); });
})();
