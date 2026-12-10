// Students page: search, row actions, profile / edit modal, delete.
// Markup (table shell, row <template>, modal) is in students.html.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  var search = "", selected = null, mode = "view";
  var body = $("#students-body"), modal = $("#student-modal"), editForm = $("#student-edit-form");

  function filtered() {
    var q = search.toLowerCase();
    return V.students.filter(function (s) {
      if (!V.matchesFilters(s)) return false;
      return (s.first_name + " " + s.last_name + " " + (s.admission_number || s.id) + " " + s.class).toLowerCase().indexOf(q) >= 0;
    });
  }
  function renderList() {
    var f = filtered();
    body.replaceChildren.apply(body, f.map(function (s, i) { return V.studentRow("tpl-student-row", s, i); }));
    $("#students-total").textContent = V.students.length;
    $("#result-count").textContent = f.length + " results";
    $("#students-empty").hidden = f.length > 0;
  }
  function find(id) { return V.students.filter(function (s) { return String(s.id) === String(id); })[0]; }
  function closeMenus() { V.$$(".student-action-menu", body).forEach(function (m) { m.hidden = true; }); }

  // ----- modal -----
  function refreshProfile() {
    var s = selected;
    V.fill(modal, {
      initials: (s.first_name || "?")[0] + (s.last_name || "")[0],
      name: s.first_name + " " + s.last_name,
      status: s.status || "active",
      admission_number: s.admission_number || "—",
      date_of_birth: s.date_of_birth || "Not provided",
      gender: s.gender ? V.words(s.gender) : "Not provided",
      class: s.class || "Not assigned",
      subtitle: s.admission_number || "Student record"
    });
  }
  function setMode(m) {
    mode = m;
    V.$$("[data-show]", modal).forEach(function (n) { n.hidden = n.dataset.show !== m; });
    refreshProfile();
  }
  function openStudent(s, m) {
    selected = Object.assign({}, s);
    if (!selected.admission_number) selected.admission_number = V.sb ? "" : String(s.id); // demo rows only have an id
    var f = editForm.elements;
    f.admission_number.value = selected.admission_number || "";
    f.first_name.value = selected.first_name || "";
    f.last_name.value = selected.last_name || "";
    f.date_of_birth.value = selected.date_of_birth || "";
    f.gender.value = selected.gender || "";
    f.status.value = (selected.status || "active").toLowerCase();
    closeMenus();
    setMode(m);
    modal.hidden = false;
    if (m === "view") V.loadStudentPerformance(s, function () { return selected && selected.id === s.id; });
  }
  function closeModal() { modal.hidden = true; selected = null; }

  async function save() {
    var f = editForm.elements, btn = $("#student-save");
    var changes = {
      admission_number: f.admission_number.value.trim(), first_name: f.first_name.value.trim(), last_name: f.last_name.value.trim(),
      date_of_birth: f.date_of_birth.value || null, gender: f.gender.value || null, status: f.status.value || "active"
    };
    btn.disabled = true; $("[data-idle]", btn).hidden = true; $("[data-busy]", btn).hidden = false;
    try {
      if (V.session && V.sb) {
        var r = await V.sb.from("students").update(changes).eq("id", selected.id).eq("school_id", V.schoolId);
        if (r.error) throw r.error;
      }
      V.students = V.students.map(function (s) { return s.id === selected.id ? Object.assign({}, s, changes) : s; });
      closeModal();
      V.notify("Student details updated.");
      renderList();
    } catch (err) {
      V.notify(err.message || "Could not update this student.");
    } finally {
      btn.disabled = false; $("[data-idle]", btn).hidden = false; $("[data-busy]", btn).hidden = true;
    }
  }

  async function remove(s) {
    if (!window.confirm("Delete " + s.first_name + " " + s.last_name + " (" + (s.admission_number || s.id) + ")? This cannot be undone.")) return;
    try {
      if (V.session && V.sb) {
        var r = await V.sb.from("students").delete().eq("id", s.id).eq("school_id", V.schoolId);
        if (r.error) throw r.error;
      }
      V.students = V.students.filter(function (x) { return x.id !== s.id; });
      if (selected && selected.id === s.id) closeModal();
      V.notify("Student record deleted.");
    } catch (err) {
      V.notify(err.message || "Could not delete this student.");
    }
    renderList();
  }

  await V.ready;
  V.initFilters();
  renderList();
  document.addEventListener("students:changed", renderList);
  document.addEventListener("filters:changed", renderList);

  $("#student-search").addEventListener("input", function (e) { search = e.target.value; renderList(); });

  body.addEventListener("click", function (e) {
    var tr = e.target.closest("tr"), btn = e.target.closest("button");
    if (tr && !btn && !e.target.closest(".student-action-menu")) { var rs = find(tr.dataset.id); if (rs) openStudent(rs, "view"); return; }
    if (!tr || !btn) return;
    var s = find(tr.dataset.id), menu = $(".student-action-menu", tr);
    if (btn.classList.contains("more-btn")) {
      var wasOpen = !menu.hidden;
      closeMenus(); menu.hidden = wasOpen;
    } else if (btn.dataset.act === "view") openStudent(s, "view");
    else if (btn.dataset.act === "edit") openStudent(s, "edit");
    else if (btn.dataset.act === "delete") { closeMenus(); remove(s); }
  });

  modal.addEventListener("click", function (e) {
    if (e.target === modal) return closeModal();
    var a = e.target.closest("[data-act]");
    if (!a) return;
    if (a.dataset.act === "close") closeModal();
    else if (a.dataset.act === "to-edit") setMode("edit");
    else if (a.dataset.act === "to-view") { setMode("view"); V.loadStudentPerformance(selected, function () { return !!selected; }); }
    else if (a.dataset.act === "delete-selected") remove(selected);
  });
  editForm.addEventListener("submit", function (e) { e.preventDefault(); save(); });
})();
