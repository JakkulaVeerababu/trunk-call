// The arc moves independently of the language selected for a live call.
// Each language owns a single focusable element, even at the seam of the loop.
export function languageArc(rail, cards) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let position = 0,
    width = 0,
    visible = false,
    frame = 0,
    last = 0,
    holdUntil = 0,
    drag;
  const count = cards.length;
  const wrap = (n) => ((n % count) + count) % count;

  function draw() {
    if (!width) return;
    const closest = wrap(Math.round(position));
    // Lay the panels along a single circular arc. The shared vanishing
    // point keeps the edges parallel as two adjacent cards pass centre.
    const step = Math.min(0.35, (1.35 * width) / railWidth);
    const radius = (width + 20) / (2 * Math.tan(step / 2));
    for (const [index, card] of cards.entries()) {
      const distance = wrap(index - position + count / 2) - count / 2;
      // Recycle a card on the far side only after it has passed the edge.
      const angle = distance * step;
      const x = Math.sin(angle) * radius;
      const hidden = Math.abs(x) > (railWidth + width * Math.cos(angle)) / 2;
      if (card.hidden !== hidden) card.hidden = hidden;
      if (card.tabIndex !== (index === closest ? 0 : -1)) card.tabIndex = index === closest ? 0 : -1;
      if (hidden) continue;
      const z = (1 - Math.cos(angle)) * radius;
      card.style.transform = `translate3d(${x}px,0,${z}px) rotateY(${-angle}rad)`;
    }
  }
  function advance(now) {
    if (last && now > holdUntil) {
      // On a narrow screen linger near the centre, then cross the gap quickly.
      // Velocity stays positive on both sides of the wrap.
      const speed = railWidth < width * 1.8 ? 0.36 + 2.42 * Math.sin(Math.PI * position) ** 2 : 1;
      position = wrap(position + (speed * Math.min(100, now - last)) / 6800);
    }
    last = now;
    draw();
    frame = requestAnimationFrame(advance);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (!visible || drag || document.hidden || calm.matches || rail.querySelector(":focus-visible")) return;
    frame = requestAnimationFrame(advance);
  }
  function center(index) {
    position = wrap(index);
    draw();
  }

  let railWidth = 0;
  rail.replaceChildren(...cards);
  new ResizeObserver(() => {
    railWidth = rail.clientWidth;
    if (!railWidth) return;
    width = cards.find((card) => !card.hidden).offsetWidth;
    draw();
  }).observe(rail);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(rail);
  document.addEventListener("visibilitychange", sync);
  calm.addEventListener("change", () => {
    if (calm.matches) center(Math.round(position));
    sync();
  });
  rail.addEventListener("focusin", (event) => {
    sync();
    if (event.target.matches(":focus-visible")) center(cards.indexOf(event.target));
  });
  rail.addEventListener("focusout", () => queueMicrotask(sync));
  rail.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    center(cards.indexOf(event.target) + step);
    cards[position].focus({ preventScroll: true });
  });

  // Capture only deliberate horizontal swipes so ordinary vertical scrolling works.
  rail.addEventListener("pointerdown", (event) => {
    if (event.button || drag || !width) return;
    drag = { x: event.clientX, y: event.clientY, start: position, id: event.pointerId, moved: false };
    sync();
  });
  rail.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(event.clientY - drag.y)) return;
      rail.setPointerCapture(event.pointerId);
      drag.moved = true;
      if (rail.contains(document.activeElement)) document.activeElement.blur();
    }
    position = wrap(drag.start - dx / (width + 20));
    draw();
  });
  function end(event) {
    if (event.pointerId !== drag?.id) return;
    if (drag.moved) {
      if (calm.matches && event.type === "pointerup") {
        const delta = (drag.x - event.clientX) / width;
        center(Math.round(drag.start + delta + Math.sign(delta) * 0.35));
      }
      holdUntil = performance.now() + 1250;
    }
    drag = null;
    sync();
  }
  rail.addEventListener("pointerleave", (event) => {
    if (!drag?.moved) end(event);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) rail.addEventListener(type, end);
  return { center };
}
