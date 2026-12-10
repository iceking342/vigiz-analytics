// Reports page: school calendar. Events live in table school_events (admins write, members read);
// demo mode (no Supabase) keeps them in memory. Sample events below seed the demo / "Add sample events".
// Markup is in reports.html (templates tpl-cal-*).
(async function () {
  "use strict";
  // Sample data. cat: term | exam | event | holiday. end is optional (inclusive).
  var SAMPLE = [
    { title: "Term 1 opening day", start: "2026-01-05", cat: "term" },
    { title: "Parents' orientation meeting", start: "2026-01-16", cat: "event" },
    { title: "Mid-term break", start: "2026-02-26", end: "2026-03-02", cat: "holiday" },
    { title: "CAT 1 assessments", start: "2026-03-09", end: "2026-03-13", cat: "exam" },
    { title: "Term 1 closing day", start: "2026-04-03", cat: "term" },
    { title: "Term 2 opening day", start: "2026-04-27", cat: "term" },
    { title: "Labour Day", start: "2026-05-01", cat: "holiday" },
    { title: "Annual sports day", start: "2026-06-12", cat: "event" },
    { title: "Mid-term exams", start: "2026-06-22", end: "2026-06-26", cat: "exam" },
    { title: "Term 2 closing day", start: "2026-08-07", cat: "term" },
    { title: "Term 3 opening day", start: "2026-08-24", cat: "term" },
    { title: "Science & talent fair", start: "2026-09-18", cat: "event" },
    { title: "Mashujaa Day", start: "2026-10-20", cat: "holiday" },
    { title: "End-of-year examinations", start: "2026-11-09", end: "2026-11-20", cat: "exam" },
    { title: "Report cards released", start: "2026-12-04", cat: "event" },
    { title: "Prize-giving & graduation day", start: "2026-12-10", cat: "event" },
    { title: "Term 3 closing day", start: "2026-12-11", cat: "term" },
    { title: "Christmas Day", start: "2026-12-25", cat: "holiday" }
  ];
  var EVENTS = SAMPLE.map(function (e, i) { return Object.assign({ id: "s" + i }, e); });
  var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var $ = function (s) { return document.querySelector(s); };
  if (!$("#school-calendar")) return;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function key(y, m, d) { return y + "-" + pad(m + 1) + "-" + pad(d); }
  function covers(e, k) { return k >= e.start && k <= (e.end || e.start); }
  function parse(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function label(e) {
    var o = { day: "numeric", month: "short" }, a = parse(e.start).toLocaleDateString("en-GB", o);
    return e.end ? a + " – " + parse(e.end).toLocaleDateString("en-GB", o) : a;
  }
  function tpl(id) { return document.getElementById(id).content.firstElementChild.cloneNode(true); }
  function f(el, k) { return el.querySelector('[data-f="' + k + '"]'); }

  var V = window.Vigiz, sb = V && V.sb, isAdmin = false, useDb = false;
  var editing = null; // id of the event being edited, or null when adding

  function fromRow(r) { return { id: r.id, title: r.title, start: r.start_date, end: r.end_date || null, cat: r.category }; }
  function toRow(e) { return { school_id: V.schoolId, title: e.title, start_date: e.start, end_date: e.end || null, category: e.cat }; }

  var now = new Date(), todayKey = key(now.getFullYear(), now.getMonth(), now.getDate());
  var year = now.getFullYear(), month = now.getMonth();

  function render() {
    $("#cal-title").textContent = MONTHS[month] + " " + year;
    var first = new Date(year, month, 1).getDay(), days = new Date(year, month + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < first; i++) { var b = tpl("tpl-cal-day"); b.classList.add("blank"); cells.push(b); }
    for (var d = 1; d <= days; d++) {
      var k = key(year, month, d), cell = tpl("tpl-cal-day"), evs = EVENTS.filter(function (e) { return covers(e, k); });
      f(cell, "num").textContent = d;
      if (k === todayKey) cell.classList.add("today");
      if (evs.length) {
        cell.classList.add("has-event", "cat-" + evs[0].cat);
        cell.title = evs.map(function (e) { return e.title; }).join("\n");
        evs.slice(0, 2).forEach(function (e) { var u = tpl("tpl-cal-dot"); u.className = "cat-" + e.cat; u.textContent = e.title; f(cell, "dots").appendChild(u); });
        if (evs.length > 2) { var more = tpl("tpl-cal-dot"); more.className = "cat-more"; more.textContent = "+" + (evs.length - 2) + " more"; f(cell, "dots").appendChild(more); }
      }
      if (isAdmin) { cell.classList.add("clickable"); (function (kk) { cell.addEventListener("click", function () { openForm(null, kk); }); })(k); }
      cells.push(cell);
    }
    var grid = $("#cal-days");
    grid.replaceChildren.apply(grid, cells);

    var mStart = key(year, month, 1), mEnd = key(year, month, days);
    var list = EVENTS.filter(function (e) { return e.start <= mEnd && (e.end || e.start) >= mStart; })
      .sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    var ul = $("#cal-events");
    ul.replaceChildren.apply(ul, list.map(function (e) {
      var li = tpl("tpl-cal-event");
      f(li, "dot").className = "cat-" + e.cat;
      f(li, "title").textContent = e.title;
      f(li, "date").textContent = label(e);
      var tools = li.querySelector("[data-admin]");
      if (isAdmin) {
        tools.hidden = false;
        f(li, "edit").addEventListener("click", function () { openForm(e); });
        f(li, "del").addEventListener("click", function () { remove(e); });
      }
      return li;
    }));
    $("#cal-empty").hidden = list.length > 0;
    $("#cal-readonly").hidden = isAdmin;
    $("#cal-add").hidden = !isAdmin;
    $("#cal-side-title").textContent = "Events in " + MONTHS[month];
  }

  function shift(n) { month += n; if (month < 0) { month = 11; year--; } else if (month > 11) { month = 0; year++; } render(); }
  $("#cal-prev").addEventListener("click", function () { shift(-1); });
  $("#cal-next").addEventListener("click", function () { shift(1); });
  $("#cal-today").addEventListener("click", function () { year = now.getFullYear(); month = now.getMonth(); render(); });
  // ---------- add / edit / delete (admins only; RLS enforces this server-side too) ----------
  var modal = $("#event-modal"), form = $("#event-form");
  function openForm(ev, date) {
    if (!isAdmin) return;
    editing = ev ? ev.id : null;
    $("#event-modal-title").textContent = ev ? "Edit event" : "Add event";
    form.elements.title.value = ev ? ev.title : "";
    form.elements.start.value = ev ? ev.start : (date || todayKey);
    form.elements.end.value = ev && ev.end ? ev.end : "";
    form.elements.cat.value = ev ? ev.cat : "event";
    modal.hidden = false;
    form.elements.title.focus();
  }
  function closeForm() { modal.hidden = true; }
  async function remove(ev) {
    if (!isAdmin || !window.confirm('Delete "' + ev.title + '"?')) return;
    if (useDb) {
      var r = await sb.from("school_events").delete().eq("id", ev.id);
      if (r.error) { V.notify("Could not delete: " + r.error.message); return; }
    }
    EVENTS = EVENTS.filter(function (x) { return x.id !== ev.id; });
    render(); V.notify("Event deleted");
  }
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var el = form.elements;
    var ev = { title: el.title.value.trim(), start: el.start.value, end: el.end.value || null, cat: el.cat.value };
    if (!ev.title || !ev.start) return;
    if (ev.end && ev.end < ev.start) { V.notify("End date must be on or after the start date"); return; }
    if (useDb) {
      var r = editing
        ? await sb.from("school_events").update(toRow(ev)).eq("id", editing).select().single()
        : await sb.from("school_events").insert(toRow(ev)).select().single();
      if (r.error) { V.notify("Could not save: " + r.error.message); return; }
      ev = fromRow(r.data);
    } else {
      ev.id = editing || "l" + Date.now();
    }
    EVENTS = editing ? EVENTS.map(function (x) { return x.id === editing ? ev : x; }) : EVENTS.concat(ev);
    var d = parse(ev.start); year = d.getFullYear(); month = d.getMonth();
    closeForm(); render(); V.notify(editing ? "Event updated" : "Event added");
  });
  $("#cal-add").addEventListener("click", function () { openForm(null); });
  modal.addEventListener("click", function (e) { if (e.target === modal || e.target.closest("[data-event-close]")) closeForm(); });

  // ---------- load data + role ----------
  EVENTS = [];
  render();
  if (V) { try { await V.ready; } catch (x) {} }
  if (sb && V.schoolId) {
    useDb = true;
    isAdmin = V.role === "school_admin";
    var res = await sb.from("school_events").select("*").eq("school_id", V.schoolId).order("start_date");
    if (res.error) { console.warn("Could not load events:", res.error.message); useDb = false; isAdmin = false; }
    else EVENTS = res.data.map(fromRow);
  } else if (!sb) {
    isAdmin = true; // demo mode: everything is in memory only
    EVENTS = SAMPLE.map(function (e, i) { return Object.assign({ id: "s" + i }, e); });
  }
  render();

  var panel = $("#school-calendar"), btn = $("#cal-toggle");
  btn.addEventListener("click", function () {
    var open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open);
    $("#cal-toggle-label").textContent = open ? "Hide calendar" : "View calendar";
    if (open) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
})();
