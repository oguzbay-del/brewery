/**
 * Scroll reveal (DS v2 section 5, WP-28).
 *
 * Adds `js-reveal` to <html>, then reveals each `[data-reveal]` element with one
 * IntersectionObserver. `[data-reveal-child]` items receive `--reveal-index`, so CSS
 * can stagger them by `--reveal-stagger`. Nothing hides when JavaScript is off, when
 * the observer is missing, or when the visitor asks for reduced motion.
 */
const TARGET = "[data-reveal], [data-reveal-child]";

/** Give every reveal child its order inside its parent, for the stagger. */
function markChildOrder(): void {
  for (const child of document.querySelectorAll<HTMLElement>("[data-reveal-child]")) {
    const parent = child.parentElement;
    if (!parent) continue;
    let index = 0;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === child) break;
      if (sibling.hasAttribute("data-reveal-child")) index += 1;
    }
    child.style.setProperty("--reveal-index", String(index));
  }
}

export function initReveal(): void {
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const targets = document.querySelectorAll<HTMLElement>(TARGET);
  if (targets.length === 0) return;
  document.documentElement.classList.add("js-reveal");
  markChildOrder();
  const observer = new IntersectionObserver((entries, obs) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-visible");
      obs.unobserve(entry.target);
    }
  }, { threshold: 0.15 });
  targets.forEach((target) => observer.observe(target));
}
