// Help chat: a floating button (bottom right) that opens a chat panel. Answers come from the
// `vigiz-chat` Edge Function (AI) when signed in, with the built-in FAQ below as the fallback.
// Markup is in each page.
(function () {
  "use strict";
  var V = window.Vigiz, $ = V.$;
  var fab = $("#help-fab"), panel = $("#help-panel");
  if (!fab || !panel) return;

  var faq = [
    { chip: "Add a student", k: ["add student", "new student", "register student", "enrol", "enroll"], a: "Click “Add student” at the top of the Dashboard or Students page, fill in the admission number and name, then save." },
    { chip: "Take attendance", k: ["attendance", "register", "present", "absent"], a: "Open Attendance in the sidebar, pick a class and date, mark each student, then save. You can also download PDF reports from that page." },
    { chip: "Enter marks", k: ["mark", "marks", "score", "enter result", "exam"], a: "Go to Examinations, open an exam, choose a class paper and type each student's score. Only teachers can enter marks." },
    { chip: "See class rankings", k: ["rank", "position", "stream", "best class"], a: "Open Classes and click a class: the Student positions table ranks its students. The “Stream ranking” button ranks every stream in that grade." },
    { chip: "Student performance", k: ["performance", "average", "progress", "student profile"], a: "Click any student on the Students page, or in a class's positions table, to see their average, subject breakdown and every result." },
    { chip: "Create a school", k: ["school", "workspace", "setup"], a: "If you see “No school workspace linked”, use the setup panel (or Create school) to enter your school's details." },
    { chip: "Sign out", k: ["sign out", "log out", "logout"], a: "Use your profile menu in the top bar and choose Sign out." }
  ];
  var greeting = "Hi! I can help you use VIGIZ. Ask about your school's results (e.g. which class has the highest average?) or how to use the app.";
  var fallback = "I'm not sure about that. Try asking about: adding students, attendance, marks, rankings, or student performance.";

  function say(text, me) {
    var m = V.clone("tpl-help-msg");
    if (me) m.classList.add("me");
    V.fill(m, { text: text });
    var box = $("#help-msgs");
    box.appendChild(m);
    box.scrollTop = box.scrollHeight;
  }
  function answer(q) {
    var t = q.toLowerCase();
    var hit = faq.filter(function (f) { return f.k.some(function (w) { return t.indexOf(w) >= 0; }); })[0];
    return hit ? hit.a : fallback;
  }
  // With a signed-in Supabase session the question goes to the `vigiz-chat` Edge Function (AI, reads
  // the school's data with the user's own permissions). Otherwise, or if that fails, the built-in FAQ answers.
  var history = [], busy = false;
  async function ask(q) {
    q = q.trim();
    if (!q || busy) return;
    say(q, true);
    if (!(V.sb && V.session && V.schoolId)) { say(answer(q)); return; }
    busy = true;
    history.push({ role: "user", content: q });
    var wait = V.clone("tpl-help-msg");
    V.fill(wait, { text: "Thinking…" });
    $("#help-msgs").appendChild(wait);
    var reply = null;
    try {
      var r = await V.sb.functions.invoke("vigiz-chat", { body: { messages: history.slice(-10) } });
      if (r.error || !r.data || !r.data.answer) throw new Error((r.data && r.data.error) || (r.error && r.error.message) || "no answer");
      reply = r.data.answer;
    } catch (err) {
      console.warn("AI help unavailable:", err.message);
    }
    wait.remove();
    if (reply) { history.push({ role: "assistant", content: reply }); say(reply); }
    else { history.pop(); say(answer(q) + "\n\n(The AI assistant is unavailable right now, so this is a built-in answer.)"); }
    busy = false;
  }

  var chips = $("#help-suggest");
  chips.replaceChildren.apply(chips, faq.map(function (f) {
    var b = V.clone("tpl-help-chip");
    b.textContent = f.chip;
    b.addEventListener("click", function () { ask(f.chip); });
    return b;
  }));
  say(greeting);

  function toggle(open) {
    panel.hidden = !open;
    fab.setAttribute("aria-expanded", String(open));
    if (open) $("#help-form").elements.q.focus();
  }
  fab.addEventListener("click", function () { toggle(panel.hidden); });
  $("#help-close").addEventListener("click", function () { toggle(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) toggle(false); });
  $("#help-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target.elements.q;
    ask(f.value); f.value = "";
  });
})();
