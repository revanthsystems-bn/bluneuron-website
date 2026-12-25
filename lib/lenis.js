/**
 * A handle on the one Lenis instance (components/SmoothScroll).
 *
 * Lenis drives `scrollTop` every frame, so `overflow: hidden` on <body> does
 * NOT stop the page moving behind a modal — Lenis simply writes the position
 * back on the next rAF tick. Locking scroll therefore has two halves, and
 * both are required: hide the overflow AND tell Lenis to stand down.
 *
 * A module-level reference rather than a context: the consumer is a scroll
 * lock, which is a document-level concern and has no business being wired
 * through the React tree. Every function here is a no-op when Lenis never
 * mounted (reduced motion, or SSR), so callers never need to check.
 */
let instance = null;

export function setLenis(next) {
  instance = next;
}

export function stopLenis() {
  instance?.stop();
}

export function startLenis() {
  instance?.start();
}

/**
 * Scroll the page to `y`, smoothly, THROUGH LENIS WHEN IT IS RUNNING.
 *
 * `window.scrollTo({ behavior: 'smooth' })` is the wrong call on this site:
 * Lenis writes `scrollTop` every frame from its own target, so the browser's
 * smooth scroll and Lenis's would be two animations fighting for the same
 * property and the page would stutter or snap back. Handing the request to
 * Lenis makes it the one thing moving the page, which is the same reason
 * components/SmoothScroll hands anchors to it.
 *
 * Falls back to the native smooth scroll when Lenis never mounted — which is
 * exactly the reduced-motion case, where `behavior: 'smooth'` is itself
 * overridden to `auto` by the rule in app/globals.css. So a visitor who asked
 * for less motion gets an instant jump rather than an animation, without this
 * function needing to know about the preference.
 *
 * The scroll is INTERRUPTIBLE on purpose: no `lock`, no `force`, so a touch
 * or a wheel tick during the animation hands control straight back.
 */
export function scrollPageTo(y, { duration = 0.45 } = {}) {
  if (instance) {
    instance.scrollTo(y, { duration });
    return;
  }
  window.scrollTo({ top: y, behavior: 'smooth' });
}
