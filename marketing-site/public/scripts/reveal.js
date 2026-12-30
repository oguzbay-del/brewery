/**
 * Scroll-reveal observer (DS v2 section 2.5).
 *
 * Adds the `.js-reveal` class to every `[data-reveal]` element, then watches
 * them with one IntersectionObserver. When an element enters the viewport it
 * receives `.is-visible`. Siblings inside the same `[data-reveal-group]` get
 * staggered transition-delay values.
 *
 * The class is added by this script only, so content stays visible when
 * JavaScript is off. `prefers-reduced-motion: reduce` is handled in CSS.
 */
(function () {
  "use strict";

  var mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (mq.matches) return;

  var targets = document.querySelectorAll("[data-reveal]");
  if (!targets.length) return;

  /* Apply stagger delays to siblings inside reveal groups. */
  var groups = document.querySelectorAll("[data-reveal-group]");
  for (var g = 0; g < groups.length; g++) {
    var children = groups[g].querySelectorAll("[data-reveal]");
    for (var k = 0; k < children.length; k++) {
      children[k].style.transitionDelay = 60 * k + "ms";
    }
  }

  /* Add the hidden state class so CSS can take over. */
  for (var i = 0; i < targets.length; i++) {
    targets[i].classList.add("js-reveal");
  }

  /* One observer for all targets. Unobserve after reveal. */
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
