// There is one recording and one interactive card per language, even across the seam.
export function turnWheel(wheel, { back, next, turned, caption, preview }) {
  const list = wheel.querySelector("ul");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let cards = [],
    front = 0,
    phase = 0,
    position = 0,
    settle = null,
    drag = null,
    visible = false,
    playing = false,
    paused = false,
    pointerFocus = null,
    last = 0,
    frame = 0,
    narrow = false;
  back.disabled = next.disabled = true;
  const mod = (i) => ((i % cards.length) + cards.length) % cards.length;

  function show(index) {
    if (index !== front && cards[front]?.classList.contains("open-call")) {
      cards[front].classList.remove("open-call");
      cards[front].querySelector(".ask")?.setAttribute("aria-expanded", "false");
    }
    front = index;
    for (const [i, card] of cards.entries()) {
      const away = Math.min(mod(i - front), mod(front - i));
      card.classList.toggle("front", away === 0);
      card.classList.toggle("gone", away > 3);
      card.inert = away !== 0;
    }
  }

  function draw(value) {
    position = value;
    list.style.setProperty("--angle", (-position * 360) / cards.length + "deg");
  }

  function lay() {
    if (!cards.length) return;
    const step = 360 / cards.length,
      wide = cards[0].offsetWidth,
      gap = wide > 580 ? 28 : 14,
      far = cards.length > 2 ? (wide + gap) / (2 * Math.tan(((step / 2) * Math.PI) / 180)) : 0;
    narrow = wheel.clientWidth < wide * 1.65;
    list.style.setProperty("--far", far.toFixed(1) + "px");
    for (const [i, card] of cards.entries()) card.style.setProperty("--turn", i * step + "deg");
  }

  // A shared angle moves the entire ring. Changing the active recording only updates
  // the label and focus targets. It never changes the language chosen for a call.
  function advance() {
    const now = performance.now();
    const elapsed = Math.max(0, now - last);
    last = now;
    if (settle) {
      const part = Math.min(1, (now - settle.start) / 480);
      draw(phase + (settle.from - phase) * (1 - part) ** 3);
      if (part >= 1) {
        settle = null;
        schedule();
        return;
      }
    } else {
      const reading = cards[front].classList.contains("open-call");
      phase += elapsed / (reading ? 18500 : 8000);
      // On small screens slow down around the centre for readability. The slope
      // stays positive, so there are no parked cards or jumps at either end.
      const bend = reading || narrow ? 0.89 : 0.42;
      const tau = 2 * Math.PI;
      draw(phase - (bend * Math.sin(tau * phase)) / tau);
      const nearest = mod(Math.round(position));
      if (nearest !== front) {
        show(nearest);
        preview(front);
      }
    }
    frame = requestAnimationFrame(advance);
  }

  function schedule() {
    cancelAnimationFrame(frame);
    if (!cards.length || drag) return;
    if (reduced.matches || !visible || document.hidden) {
      if (settle) draw(phase);
      settle = null;
      return;
    }
    const focus = document.activeElement;
    const keyboard = wheel.contains(focus) && (focus !== pointerFocus || focus.matches(":focus-visible"));
    if (!settle && (keyboard || paused || playing || !preview || cards.length < 2)) return;
    last = performance.now();
    frame = requestAnimationFrame(advance);
  }

  function center(index) {
    // Keep the angle unwrapped, taking the closest copy of the requested card.
    phase = index + cards.length * Math.round((position - index) / cards.length);
    settle = position === phase ? null : { from: position, start: performance.now() };
    schedule();
  }

  function sync() {
    if (!caption) return;
    caption.hidden = !cards.length;
    caption.disabled = reduced.matches || cards.length < 2;
    const running = !paused && !caption.disabled;
    caption.dataset.running = String(running);
    caption.title = caption.disabled ? "" : running ? "Pause rotation" : "Start rotation";
    caption.setAttribute("aria-live", running ? "off" : "polite");
    if (!running && cards.length) center(front);
    else schedule();
  }
  if (caption && preview) {
    caption.onclick = () => {
      paused = !paused;
      sync();
    };
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", schedule);
    wheel.addEventListener("focusin", (event) => {
      if (event.target !== pointerFocus && cards.length) center(front);
    });
    wheel.addEventListener("focusout", (event) => {
      if (event.target === pointerFocus) pointerFocus = null;
      queueMicrotask(schedule);
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }).observe(wheel);
  }

  function go(index, tell = true) {
    if (!cards.length || !Number.isInteger(index)) return;
    show(mod(index));
    center(front);
    if (tell) turned(front);
  }
  back.onclick = () => go(front - 1);
  next.onclick = () => go(front + 1);
  wheel.addEventListener("keydown", (event) => {
    pointerFocus = null;
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move || cards.length < 2) return schedule();
    event.preventDefault();
    go(front + move);
    cards[front].querySelector("button")?.focus({ preventScroll: true });
  });

  wheel.addEventListener("pointerdown", (event) => {
    if (event.button || drag || cards.length < 2) return;
    const width = cards[0].offsetWidth;
    if (width) {
      cancelAnimationFrame(frame);
      pointerFocus = event.target.closest("button, a, .reply");
      drag = { x: event.clientX, start: position, id: event.pointerId, width };
    }
  });
  wheel.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const moved = event.clientX - drag.x;
    if (!drag.on) {
      if (Math.abs(moved) < 8) return;
      drag.on = true;
      wheel.setPointerCapture(drag.id);
      wheel.classList.add("held");
    }
    draw(drag.start - moved / drag.width);
  });
  const drop = (event) => {
    if (drag?.id !== event.pointerId) return;
    const { x, on, width } = drag;
    drag = null;
    if (!on) return schedule();
    wheel.classList.remove("held");
    if (event.type !== "pointerup") return center(front);
    const moved = event.clientX - x;
    const steps = Math.round(-moved / width + (Math.abs(moved) > 60 ? -Math.sign(moved) * 0.4 : 0));
    go(front + steps);
    // A release after a drag must not play a sample.
    const quiet = (event) => event.stopPropagation();
    wheel.addEventListener("click", quiet, { capture: true });
    setTimeout(() => wheel.removeEventListener("click", quiet, { capture: true }), 60);
  };
  wheel.addEventListener("pointerup", drop);
  wheel.addEventListener("pointercancel", drop);
  wheel.addEventListener("lostpointercapture", drop);
  wheel.addEventListener("pointerleave", (event) => {
    if (!drag?.on) drop(event);
  });
  wheel.addEventListener("click", (event) => {
    if (cards.length < 2 || event.target.closest("li.front")) return;
    const box = cards[front].getBoundingClientRect();
    if (event.clientX < box.left) go(front - 1);
    if (event.clientX > box.right) go(front + 1);
  });
  new ResizeObserver(lay).observe(wheel);
  return {
    fill(rows, first = 0) {
      if (drag && wheel.hasPointerCapture(drag.id)) wheel.releasePointerCapture(drag.id);
      drag = settle = null;
      wheel.classList.remove("held");
      back.disabled = next.disabled = rows.length < 2;
      cards = rows;
      list.replaceChildren(...rows);
      show(Number.isInteger(first) && rows[first] ? first : 0);
      if (rows.length) {
        phase = front;
        draw(phase);
        lay();
      }
      sync();
    },
    playback(active) {
      playing = active;
      if (active && cards.length) center(front);
      else schedule();
    },
    go,
  };
}
