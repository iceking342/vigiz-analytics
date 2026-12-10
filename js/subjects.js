// Subjects page: lists subjects with how many teachers and classes they involve
// (table `subjects` + `class_subject_teachers`). Markup is in subjects.html.
(async function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;

  await V.ready;
  if (!V.sb || !V.schoolId) return;

  var r = await V.sb.from("subjects").select("id,name,code,class_subject_teachers(class_id,staff_id)").eq("school_id", V.schoolId).order("name");
  if (r.error) { V.notify(r.error.message); return; }
  var subjects = r.data || [];

  var body = $("#subjects-body");
  body.replaceChildren.apply(body, subjects.map(function (s) {
    var a = s.class_subject_teachers || [], teachers = [], classes = [];
    a.forEach(function (x) {
      if (teachers.indexOf(x.staff_id) < 0) teachers.push(x.staff_id);
      if (classes.indexOf(x.class_id) < 0) classes.push(x.class_id);
    });
    var tr = V.clone("tpl-subject-row");
    V.fill(tr, { name: s.name, code: s.code || "—", teachers: teachers.length, classes: classes.length });
    return tr;
  }));
  $("#subjects-total").textContent = subjects.length;
  $("#subjects-empty").hidden = subjects.length > 0;
})();
