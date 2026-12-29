// Dark or light, set before the first paint. The choice stays on this device and reaches every open page and tool.
(() => {
  const KEY = "trunk-call-theme",
    root = document.documentElement;
  const stored = () => {
    try {
      return localStorage.getItem(KEY) === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  };
  const label = () => {
    const text = root.dataset.theme === "light" ? "Switch to dark mode" : "Switch to light mode";
    for (const button of document.querySelectorAll(".theme-switch")) {
      button.setAttribute("aria-label", text);
      button.title = text;
    }
  };
  function wear(theme) {
    root.dataset.theme = theme;
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = theme === "light" ? "#f4f5f7" : "#07080b";
    label();
    // Tools open inside this page change in the same moment.
    for (const frame of document.querySelectorAll("iframe"))
      try {
        const inside = frame.contentDocument?.documentElement;
        if (inside && inside.dataset.theme !== theme) {
          inside.dataset.theme = theme;
          frame.contentWindow.dispatchEvent(new CustomEvent("themechange", { detail: theme }));
        }
      } catch {
        // A frame from another place keeps its own colours.
      }
    dispatchEvent(new CustomEvent("themechange", { detail: theme }));
  }
  wear(stored());

  let changing = false;
  async function change(button) {
    if (changing) return;
    changing = true;
    const theme = root.dataset.theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // Without storage the choice lasts until the page closes.
    }
    // The photographs for the other mode may need a moment. Never wait long for them.
    const waits = [];
    dispatchEvent(new CustomEvent("themeprepare", { detail: { theme, wait: (work) => waits.push(work) } }));
    if (waits.length)
      await Promise.race([Promise.allSettled(waits), new Promise((resolve) => setTimeout(resolve, 1600))]);
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      wear(theme);
      changing = false;
      return;
    }
    // The new mode opens like an iris from the switch that was pressed.
    const box = button.getBoundingClientRect(),
      x = box.left + box.width / 2,
      y = box.top + box.height / 2,
      far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const turn = document.startViewTransition(() => wear(theme));
    turn.ready
      .then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
          { duration: 720, easing: "cubic-bezier(0.6, 0, 0.15, 1)", pseudoElement: "::view-transition-new(root)" },
        ),
      )
      .catch(() => {});
    await turn.finished.catch(() => {});
    changing = false;
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.(".theme-switch");
    if (button) void change(button);
  });
  addEventListener("storage", (event) => {
    if (event.key === KEY && stored() !== root.dataset.theme) wear(stored());
  });
  addEventListener("pageshow", (event) => {
    if (event.persisted && stored() !== root.dataset.theme) wear(stored());
  });
  document.addEventListener("DOMContentLoaded", label);
})();
