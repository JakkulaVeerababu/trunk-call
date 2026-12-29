// Eleven calls on a wheel. Turn it by dragging, with the two keys, or with the arrows on a keyboard.
export function turnWheel(wheel, { back, next, turned, caption, preview }) {
  const list = wheel.querySelector("ul");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let cards = [],
    front = 0,
    angle = 0,
    drag = null,
    visible = false,
    playing = false,
    paused = false,
    pointerFocus = null,
    progress,
    timer = 0;
  back.disabled = next.disabled = true;
  const mod = (i) => ((i % cards.length) + cards.length) % cards.length;
  function cancel() {
    clearTimeout(timer);
    progress?.cancel();
  }
  // Leave keyboard focus in place. A mouse click can also leave a button focused,
  // but it shouldn't freeze the whole gallery after a recording finishes.
  function canAdvance() {
    const focused = document.activeElement;
    if (wheel.contains(focused) && (focused !== pointerFocus || focused.matches(":focus-visible"))) return false;
    return !paused && !reduced.matches && visible && !document.hidden && !drag && !playing && cards.length > 1;
  }
  function schedule() {
    cancel();
    if (!preview || !canAdvance()) return;
    const duration = cards[front].classList.contains("open-call") ? 11000 : 4600;
    progress = caption.animate({ backgroundSize: ["0% 2px", "100% 2px"] }, duration);
    timer = setTimeout(() => {
      if (!canAdvance()) return;
      // Advance right to left, including the final wrap. A preview never changes the caller's language.
      go(front + 1, false);
      preview(front);
    }, duration);
  }
  function sync() {
    if (!caption) return;
    caption.hidden = !cards.length;
    caption.disabled = reduced.matches || cards.length < 2;
    const running = !paused && !caption.disabled;
    caption.dataset.running = String(running);
    caption.title = caption.disabled ? "" : running ? "Pause rotation" : "Start rotation";
    caption.setAttribute("aria-live", running ? "off" : "polite");
    schedule();
  }
  if (caption && preview) {
    // The language label doubles as the motion control. No extra play symbol beside the audio player.
    caption.onclick = () => {
      paused = !paused;
      sync();
    };
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", schedule);
    wheel.addEventListener("focusin", schedule);
    wheel.addEventListener("focusout", (event) => {
      if (event.target === pointerFocus) pointerFocus = null;
      queueMicrotask(schedule);
    });
    wheel.addEventListener("keydown", () => {
      pointerFocus = null;
      cancel();
    });
    wheel.addEventListener("scroll", schedule, true);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }).observe(wheel);
  }
  function lay() {
    if (!cards.length) return;
    // Place the ring before allowing a transition. Otherwise all 11 cards
    // briefly fly out from the same point at first paint or on resize.
    list.classList.add("placing");
    const step = 360 / cards.length,
      wide = cards[0].offsetWidth,
      gap = wide > 580 ? 22 : 12,
      far = cards.length > 2 ? (wide + gap) / (2 * Math.tan(((step / 2) * Math.PI) / 180)) : 0;
    list.style.setProperty("--far", far.toFixed(1) + "px");
    for (const [i, card] of cards.entries()) card.style.setProperty("--turn", (i * step).toFixed(3) + "deg");
    show();
    list.getBoundingClientRect();
    list.classList.remove("placing");
  }
  function show() {
    list.style.setProperty("--angle", (-angle).toFixed(3) + "deg");
    for (const [i, card] of cards.entries()) {
      const away = Math.min(mod(i - front), mod(front - i));
      card.classList.toggle("front", away === 0);
      card.classList.toggle("near", away === 1);
      card.classList.toggle("gone", away > 2);
      card.inert = away !== 0;
    }
  }
  function go(index, tell = true) {
    if (!cards.length || !Number.isInteger(index)) return;
    // Always the short way round, so the last card is the neighbour of the first.
    let move = mod(index) - front;
    if (move > cards.length / 2) move -= cards.length;
    if (move < -cards.length / 2) move += cards.length;
    if (move && cards[front].classList.contains("open-call")) {
      cards[front].classList.remove("open-call");
      cards[front].querySelector(".ask")?.setAttribute("aria-expanded", "false");
    }
    front = mod(index);
    angle = Math.round(angle / (360 / cards.length) + move) * (360 / cards.length);
    show();
    if (tell) turned(front);
    schedule();
  }
  back.onclick = () => go(front - 1);
  next.onclick = () => go(front + 1);
  wheel.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move || cards.length < 2) return;
    event.preventDefault();
    go(front + move);
    cards[front].querySelector("button")?.focus({ preventScroll: true });
  });
  wheel.addEventListener("pointerdown", (event) => {
    if (event.button || drag || cards.length < 2) return;
    const width = cards[0].offsetWidth;
    if (width) {
      cancel();
      pointerFocus = event.target.closest("button, a, .reply");
      drag = { x: event.clientX, moved: 0, id: event.pointerId, width };
    }
  });
  wheel.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    drag.moved = event.clientX - drag.x;
    if (Math.abs(drag.moved) < 8) return;
    if (!drag.on) {
      drag.on = true;
      wheel.setPointerCapture(drag.id);
      wheel.classList.add("held");
    }
    const step = 360 / cards.length;
    list.style.setProperty("--angle", (-angle + (drag.moved / drag.width) * step).toFixed(3) + "deg");
  });
  const drop = (event) => {
    if (drag?.id !== event.pointerId) return;
    const { moved, on, width } = drag;
    drag = null;
    schedule();
    if (!on) return;
    wheel.classList.remove("held");
    if (event.type !== "pointerup") return show();
    const steps = Math.round(-moved / width + (Math.abs(moved) > 60 ? -Math.sign(moved) * 0.4 : 0));
    go(front + steps);
    // The press that ends a drag must not play a call.
    const quiet = (event) => event.stopPropagation();
    addEventListener("click", quiet, { capture: true });
    setTimeout(() => removeEventListener("click", quiet, { capture: true }), 60);
  };
  wheel.addEventListener("pointerup", drop);
  wheel.addEventListener("pointercancel", drop);
  wheel.addEventListener("lostpointercapture", drop);
  // A press can leave the wheel before crossing the drag threshold.
  wheel.addEventListener("pointerleave", (event) => {
    if (!drag?.on) drop(event);
  });
  // A neighbour can be pressed to bring it to the front.
  wheel.addEventListener("click", (event) => {
    if (cards.length < 2 || event.target.closest("li.front")) return;
    const box = wheel.getBoundingClientRect(),
      side = event.clientX - box.left - box.width / 2;
    if (Math.abs(side) > cards[0].offsetWidth / 2) go(front + Math.sign(side));
  });
  new ResizeObserver(lay).observe(wheel);
  return {
    fill(rows, first = 0) {
      // A new sample list can arrive in the middle of a gesture.
      if (drag && wheel.hasPointerCapture(drag.id)) wheel.releasePointerCapture(drag.id);
      drag = null;
      wheel.classList.remove("held");
      back.disabled = next.disabled = rows.length < 2;
      cards = rows;
      front = Number.isInteger(first) && rows[first] ? first : 0;
      angle = rows.length ? (front * 360) / rows.length : 0;
      list.replaceChildren(...rows);
      lay();
      sync();
    },
    playback(active) {
      playing = active;
      schedule();
    },
    go,
  };
}
