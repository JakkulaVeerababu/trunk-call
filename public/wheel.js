// Eleven calls on a wheel. Turn it by dragging, with the two keys, or with the arrows on a keyboard.
export function turnWheel(wheel, { back, next, turned }) {
  const list = wheel.querySelector("ul");
  let cards = [],
    front = 0,
    angle = 0,
    drag = null;
  back.disabled = next.disabled = true;
  const mod = (i) => ((i % cards.length) + cards.length) % cards.length;
  function lay() {
    if (!cards.length) return;
    const step = 360 / cards.length,
      wide = cards[0].offsetWidth,
      far = cards.length > 2 ? (wide / 2 + 14) / Math.tan(((step / 2) * Math.PI) / 180) : 0;
    list.style.setProperty("--far", far.toFixed(1) + "px");
    for (const [i, card] of cards.entries()) card.style.setProperty("--turn", (i * step).toFixed(3) + "deg");
    show();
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
    front = mod(index);
    angle = Math.round(angle / (360 / cards.length) + move) * (360 / cards.length);
    show();
    if (tell) turned(front);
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
    if (width) drag = { x: event.clientX, moved: 0, id: event.pointerId, width };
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
    },
    go,
  };
}
