/**
 * Scroll-reveal observer (DS v2 section 2.5).
 *
 * Adds the `.js-reveal` class to every `[data-reveal]` element, then watches
 * them with one IntersectionObserver. When an element enters the viewport it
 * gets `.is-visible`. Siblings inside the same `[data-reveal-group]` receive
 * a staggered transition-delay.
 *
 * The class is added by this script only, so content stays visible when
 * JavaScript is off. `prefers-reduced-motion: reduce` is handled in CSS.
 */
(function () {
  if (typeof window === "undefined") return;

  var mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (mq.matches) return;

  var targets = document.querySelectorAll("[data-reveal]");
  if (!targets.length) return;

  /* Group siblings get stagger delays. */
  var groups = document.querySelectorAll("[data-reveal-group]");
  for (var g = 0; g < groups.length; g++) {
    var kids = groups[g].querySelectorAll("[data-reveal]");
    for (var k = 0; k < kids.length; k++) {
      kids[k].style.transitionDelay = 60 * k + "ms";
    }
  }

  /* Add the hidden state. */
  for (var i = 0; i < targets.length; i++) {
    targets[i].classList.add("js-reveal");
  }

  /* Observe and reveal on intersection. */
  var io = new IntersectionObserver(
    function (entries) {
      for (var e = 0; e < entries.length; e++) {
        if (entries[e].isIntersecting) {
          entries[e].target.classList.add("is-visible");
          io.unobserve(entries[e].target);
        }
      }
    },
    { threshold: 0.1 }
  );

  for (var j = 0; j < targets.length; j++) {
    io.observe(targets[j]);
  }
})();
