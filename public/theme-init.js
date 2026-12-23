// Applied before hydration so the saved theme is in place on first paint.
// Must stay in sync with THEMES in src/lib/theme.ts.
(function () {
  try {
    var t = localStorage.getItem("tsync-theme");
    var allowed = ["light", "dark", "pink", "green"];
    if (allowed.indexOf(t) < 0) t = "light";
    document.documentElement.setAttribute("data-theme", t);
  } catch (e) {}

  try {
    var m = localStorage.getItem("tsync-motion");
    if (m === "full" || m === "reduced") {
      document.documentElement.setAttribute("data-motion", m);
    } else {
      document.documentElement.removeAttribute("data-motion");
    }
  } catch (e) {}
})();
