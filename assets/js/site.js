(function () {
  // Tells the inline safety check in <head> that this script loaded; without it the page
  // drops the hidden "reveal" state after 2.5s so content is never left invisible.
  window.siteReady = true;
  document.documentElement.classList.add("js");

  // Slide-up reveal on scroll, staggered inside each row (Renge-style motion)
  var items = document.querySelectorAll(".reveal");
  items.forEach(function (el) {
    var parent = el.parentElement;
    if (parent && (parent.classList.contains("card-row") || parent.classList.contains("card-grid"))) {
      var i = Array.prototype.indexOf.call(parent.children, el);
      el.style.setProperty("--delay", (i % 4) * 0.08 + "s");
    }
  });
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add("is-in"); });
  }

  // Category filter on the articles page
  var buttons = document.querySelectorAll(".filter");
  if (!buttons.length) return;
  var scopes = document.querySelectorAll(".js-filter-scope");

  function apply(cat) {
    buttons.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.filter === cat));
    });
    scopes.forEach(function (scope) {
      var visible = 0;
      scope.querySelectorAll("[data-category]").forEach(function (el) {
        var show = cat === "all" || el.dataset.category === cat;
        el.hidden = !show;
        if (show) { visible++; el.classList.add("is-in"); }
      });
      scope.classList.toggle("is-empty", visible === 0);
    });
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      apply(b.dataset.filter);
      try {
        var url = new URL(location.href);
        if (b.dataset.filter === "all") url.searchParams.delete("category");
        else url.searchParams.set("category", b.dataset.filter);
        history.replaceState(null, "", url);
      } catch (e) {}
    });
  });

  // Open with a filter from the URL, e.g. /articles/?category=Health
  var initial = new URLSearchParams(location.search).get("category");
  if (initial && document.querySelector('.filter[data-filter="' + initial.replace(/"/g, "") + '"]')) apply(initial);
})();
