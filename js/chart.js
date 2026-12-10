// Dependency-free SVG area chart (replaces recharts' AreaChart on the dashboard).
(function () {
  var NS = "http://www.w3.org/2000/svg";

  // Monotone cubic path (same family as d3 curveMonotoneX / recharts "monotone").
  function monotone(p) {
    var n = p.length, d = [], m = [], t = [], i;
    if (n < 2) return "M" + p[0][0] + "," + p[0][1];
    for (i = 0; i < n - 1; i++) {
      d[i] = p[i + 1][0] - p[i][0];
      m[i] = (p[i + 1][1] - p[i][1]) / d[i];
    }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) {
      t[i] = m[i - 1] * m[i] <= 0 ? 0 :
        3 * (d[i - 1] + d[i]) / ((2 * d[i] + d[i - 1]) / m[i - 1] + (d[i] + 2 * d[i - 1]) / m[i]);
    }
    var s = "M" + p[0][0] + "," + p[0][1];
    for (i = 0; i < n - 1; i++) {
      s += "C" + (p[i][0] + d[i] / 3) + "," + (p[i][1] + t[i] * d[i] / 3) + "," +
        (p[i + 1][0] - d[i] / 3) + "," + (p[i + 1][1] - t[i + 1] * d[i] / 3) + "," +
        p[i + 1][0] + "," + p[i + 1][1];
    }
    return s;
  }

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  window.drawTrendChart = function (host, data) {
    if (!host) return;
    host.replaceChildren();
    var W = host.clientWidth, H = host.clientHeight;
    if (!W || !H) return;
    var L = 38, R = W - 10, T = 8, B = H - 30, min = 50, max = 100;
    var X = function (i) { return L + (data.length < 2 ? 0 : i * (R - L) / (data.length - 1)); };
    var Y = function (v) { return B - (v - min) / (max - min) * (B - T); };
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H }, host);

    var defs = el("defs", {}, svg);
    var g = el("linearGradient", { id: "scoreFill", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el("stop", { offset: "0%", "stop-color": "#6576e8", "stop-opacity": 0.22 }, g);
    el("stop", { offset: "100%", "stop-color": "#6576e8", "stop-opacity": 0 }, g);

    [50, 62.5, 75, 87.5, 100].forEach(function (v) {
      el("line", { x1: L, x2: R, y1: Y(v), y2: Y(v), stroke: "#edf0f5", "stroke-dasharray": "3 5" }, svg);
      var tx = el("text", { x: L - 8, y: Y(v), "text-anchor": "end", dy: "0.32em", fill: "#8b93a7", "font-size": 11 }, svg);
      tx.textContent = v;
    });
    data.forEach(function (d, i) {
      var tx = el("text", { x: X(i), y: B + 16, "text-anchor": "middle", fill: "#8b93a7", "font-size": 11 }, svg);
      tx.textContent = d.term;
    });

    var pts = function (k) { return data.map(function (d, i) { return [X(i), Y(d[k])]; }); };
    var sp = pts("score"), ap = pts("attendance");
    var line = monotone(sp);
    el("path", { d: line + "L" + X(data.length - 1) + "," + B + "L" + X(0) + "," + B + "Z", fill: "url(#scoreFill)" }, svg);
    el("path", { d: line, fill: "none", stroke: "#6576e8", "stroke-width": 2.5 }, svg);
    el("path", { d: monotone(ap), fill: "none", stroke: "#20b99a", "stroke-width": 2.5 }, svg);

    var cursor = el("line", { y1: T, y2: B, stroke: "#ccc", visibility: "hidden" }, svg);
    var dot1 = el("circle", { r: 4, fill: "#6576e8", stroke: "#fff", "stroke-width": 2, visibility: "hidden" }, svg);
    var dot2 = el("circle", { r: 4, fill: "#20b99a", stroke: "#fff", "stroke-width": 2, visibility: "hidden" }, svg);
    var tip = document.createElement("div");
    tip.className = "chart-tip";
    var tipTerm = document.createElement("p"), tipScore = document.createElement("div"), tipAtt = document.createElement("div");
    tipScore.style.color = "#6576e8"; tipAtt.style.color = "#20b99a";
    tip.append(tipTerm, tipScore, tipAtt);
    host.appendChild(tip);

    function hide() {
      [cursor, dot1, dot2].forEach(function (e) { e.setAttribute("visibility", "hidden"); });
      tip.style.display = "none";
    }
    svg.addEventListener("mouseleave", hide);
    svg.addEventListener("mousemove", function (ev) {
      var mx = ev.clientX - svg.getBoundingClientRect().left;
      if (mx < L - 4 || mx > R + 4) return hide();
      var idx = Math.max(0, Math.min(data.length - 1, Math.round((mx - L) / ((R - L) / (data.length - 1)))));
      var x = X(idx), d = data[idx];
      cursor.setAttribute("x1", x); cursor.setAttribute("x2", x); cursor.setAttribute("visibility", "visible");
      dot1.setAttribute("cx", x); dot1.setAttribute("cy", Y(d.score)); dot1.setAttribute("visibility", "visible");
      dot2.setAttribute("cx", x); dot2.setAttribute("cy", Y(d.attendance)); dot2.setAttribute("visibility", "visible");
      tipTerm.textContent = d.term;
      tipScore.textContent = "score : " + d.score;
      tipAtt.textContent = "attendance : " + d.attendance;
      tip.style.display = "block";
      var left = x + 12;
      if (left + tip.offsetWidth > W) left = x - 12 - tip.offsetWidth;
      tip.style.left = left + "px";
      tip.style.top = Math.max(0, Math.min(H - tip.offsetHeight, Y(d.score) - 20)) + "px";
    });
  };
})();
