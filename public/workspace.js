// Main navigation. Tools retain their own document, CSS, media and call state.
// Only public route names and a supported language can appear in shared links.
const tools = new Map([
  ["connect", "Family messages"],
  ["keypad", "Keypad"],
  ["tour", "Market prices"],
  ["schemes", "Scheme guide"],
  ["showcase", "Guided demo"],
  ["watch", "Watch a call"],
  ["harvest", "Harvest planner"],
  ["harvest-film", "Farm film"],
  ["cooperative", "Shared transport"],
  ["story", "Our story"],
  ["report", "Test results"],
  ["field", "Field pilot"],
  ["practice", "Practice form"],
  ["decision", "Price callback"],
]);
const langs = new Set("te hi en ta kn ml mr gu bn pa od".split(" "));
const byId = (id) => document.getElementById(id);
const shell = byId("workspace"),
  slot = byId("workspace-content"),
  back = byId("workspace-home");
const title = byId("workspace-title"),
  notice = byId("workspace-notice");
const menu = byId("tool-menu"),
  explore = byId("desk-switch");
const originalTitle = document.title;
let current = "",
  restoreY = 0,
  origin,
  timer;
const homeButton = document.querySelector(".headrow .brand");
let mountedRoute = "";
const routeFor = (name, lang) => {
  if (!tools.has(name)) return null;
  if (
    lang &&
    (!(name === "connect" || name === "keypad") ||
      !langs.has(lang) ||
      (name === "connect" && !["en", "hi", "te"].includes(lang)))
  )
    return null;
  return {
    name,
    hash: "#" + name + (lang ? "/" + lang : ""),
    path: "/" + name + ".html" + (lang ? "?lang=" + lang : ""),
  };
};
// Extra public entry points are explicit, so a shared link cannot load a
// visitor-supplied address, replay ID or draft inside a trusted tool.
const entries = new Map([
  ["keypad/te/train", ["keypad", "/keypad.html?lang=te&sample=train#tasks"]],
  ["showcase/handset", ["showcase", "/showcase.html#handset"]],
  ["tour/pickup", ["tour", "/tour.html#pickup"]],
  ["field/participate", ["field", "/field.html#participate"]],
  ["cooperative/review", ["cooperative", "/cooperative.html#review"]],
  ["report/field", ["report", "/report.html#field"]],
]);
function entry(key) {
  const [name, path] = entries.get(key);
  return { name, path, hash: "#" + key };
}
const routeOf = (hash) => {
  if (entries.has(hash.slice(1))) return entry(hash.slice(1));
  const m = /^#([a-z-]+)(?:\/([a-z]{2}))?$/.exec(hash);
  return m ? routeFor(m[1], m[2]) : null;
};
const fromHash = () => routeOf(location.hash);
function message(text) {
  clearTimeout(timer);
  notice.textContent = text;
  notice.hidden = false;
  timer = setTimeout(() => {
    notice.hidden = true;
  }, 4300);
}
// Keep a single keypad in this tab. Its socket, device identity and unlocked
// chime survive tool changes. Never copy caller details out to the home page.
const panel = byId("keypad-panel"),
  alertBox = byId("callback-alert"),
  guard = byId("study-guard");
let keypad, leaveStudy;
const padDoc = () => keypad?.contentDocument;
const liveCall = () => !!padDoc()?.querySelector("#end:enabled,html[data-reading]");
const busyNote = () =>
  padDoc()?.documentElement.hasAttribute("data-reading")
    ? "Your letter is still being read. Stay here for the answer."
    : "End your call on the keypad before leaving.";
const ringing = () => !!padDoc()?.querySelector(".phone.ringing");
const floating = () => panel.matches(":modal");
function hush(doc) {
  for (const media of doc?.querySelectorAll("audio,video") || []) media.pause();
  if (doc && doc === padDoc()) doc.dispatchEvent(new Event("keypadhide"));
}
function callbackChange() {
  if (!ringing()) {
    if (alertBox.open) alertBox.close();
    return;
  }
  if (panel.open) {
    if (menu.open) menu.close();
    return;
  }
  if (alertBox.open) return;
  byId("callback-description").textContent = padDoc().querySelector(".phone[data-free-ring]")
    ? "Your browser reminder is ready. You can return here after listening. No microphone needed."
    : "Your live callback is ready. Your microphone stays off until you turn it on. Return here after the call.";
  alertBox.showModal();
}
function decline() {
  if (ringing()) padDoc().getElementById("end").click();
  if (alertBox.open) alertBox.close();
}
byId("callback-decline").onclick = decline;
alertBox.oncancel = decline;
byId("callback-answer").onclick = () => {
  alertBox.close();
  if (!ringing() || panel.open) return;
  hush(document);
  hush(slot.firstElementChild?.contentDocument);
  byId("callback-status").textContent = "Your callback";
  panel.showModal();
  for (const dialog of padDoc().querySelectorAll("dialog[open]")) dialog.close();
  padDoc().getElementById("phone").scrollIntoView({ block: "nearest" });
  padDoc().getElementById("call").click();
  keypad.focus();
};
function returnToTool() {
  if (liveCall()) {
    byId("callback-status").textContent = busyNote();
    return;
  }
  hush(padDoc());
  panel.close();
}
byId("callback-return").onclick = returnToTool;
panel.oncancel = (e) => {
  e.preventDefault();
  if (floating()) returnToTool();
};
function dirtyStudy() {
  return (
    current === "field" && slot.firstElementChild?.contentDocument?.documentElement.hasAttribute("data-unsaved-study")
  );
}
function askToLeave(next, target, anchor) {
  if (menu.open) menu.close();
  if (guard.open) return;
  leaveStudy = () => navigate(next, target, anchor, true);
  guard.showModal();
}
guard.onclose = () => {
  if (!guard.open) leaveStudy = undefined;
};
byId("guard-stay").onclick = () => guard.close();
byId("guard-save").onclick = () => {
  guard.close();
  slot.firstElementChild?.contentDocument?.getElementById("save-study")?.click();
  message("Check your private download before leaving.");
};
byId("guard-leave").onclick = () => {
  guard.close();
  leaveStudy?.();
};
function navigate(next, target, anchor = "", discard = false) {
  if (floating()) {
    returnToTool();
    return;
  }
  if (!discard && dirtyStudy()) return askToLeave(next, target, anchor);
  if (liveCall()) {
    menu.close();
    message(busyNote());
    return;
  }
  if (!current && next) {
    restoreY = scrollY;
    origin = menu.open ? explore : target;
  }
  if (menu.open) menu.close();
  if (!current && !next) return;
  const hash = next?.hash ?? (anchor || "");
  if (location.hash !== hash) history.pushState(null, "", location.pathname + location.search + hash);
  mount(next, anchor);
}
function keydown(event) {
  if (
    event.key === "Escape" &&
    floating() &&
    event.target?.ownerDocument === padDoc() &&
    !padDoc().querySelector("dialog[open]")
  ) {
    event.preventDefault();
    returnToTool();
    return;
  }
  if (
    event.defaultPrevented ||
    event.key !== "Escape" ||
    !current ||
    menu.open ||
    event.target?.ownerDocument?.querySelector("dialog[open]")
  )
    return;
  event.preventDefault();
  navigate(null);
}
function follow(event) {
  const link = event.target.closest?.("a[href]");
  if (
    !link ||
    event.defaultPrevented ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.metaKey ||
    event.button !== 0 ||
    link.hasAttribute("download")
  )
    return;
  const href = link.getAttribute("href");
  if (href === "#workspace-frame" && current) {
    event.preventDefault();
    byId("workspace-frame")?.focus();
    return;
  }
  if (!href || href.startsWith("#")) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.protocol !== location.protocol) return;
  if (floating() && link.ownerDocument === padDoc()) {
    event.preventDefault();
    byId("callback-status").textContent = "Return to the site to open another tool.";
    return;
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    const shared = routeOf(url.hash);
    if (shared) {
      event.preventDefault();
      navigate(shared, link);
      return;
    }
    if (!current) return;
    event.preventDefault();
    navigate(null, link, url.hash);
    return;
  }
  const path = /^\/([a-z-]+)\.html$/.exec(url.pathname)?.[1] || (url.pathname === "/watch" ? "watch" : "");
  for (const [key, [, publicPath]] of entries) {
    if (publicPath === url.pathname + url.search + url.hash) {
      event.preventDefault();
      navigate(entry(key), link);
      return;
    }
  }
  const tool = routeFor(path, url.searchParams.get("lang"));
  if (!tool || [...url.searchParams.keys()].some((k) => k !== "lang")) return;
  // Private handoffs stay on the standalone route. Do not promote their
  // payloads into a top-level link or copy data out of their document.
  if (url.hash && !/^#(?:tasks|journey|handset|participate|pickup|examples|results|demo|home|about)$/.test(url.hash))
    return;
  event.preventDefault();
  navigate(tool, link, url.hash);
}
function prepare(frame, next) {
  if (!frame.isConnected) return;
  const doc = frame.contentDocument;
  if (!doc || doc.location.origin !== location.origin || doc.location.href === "about:blank") return;
  const loaded = /^\/([a-z-]+)\.html$/.exec(doc.location.pathname)?.[1];
  if (loaded && tools.has(loaded) && loaded !== next.name) {
    current = loaded;
    title.textContent = tools.get(current);
    frame.title = tools.get(current);
    document.title = frame.title + " · Trunk Call";
    mountedRoute = "#" + current;
    history.replaceState(null, "", location.pathname + mountedRoute);
  }
  if (frame.id === "workspace-frame") shell.removeAttribute("aria-busy");
  doc.addEventListener("click", follow);
  doc.addEventListener("keydown", keydown);
  doc.documentElement.dataset.tool = loaded || current;
  doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  const css = doc.createElement("link");
  css.rel = "stylesheet";
  css.href = "/in-workspace.css";
  doc.head.append(css);
  if (frame === keypad) {
    doc.addEventListener("callbackchange", callbackChange);
    doc.addEventListener("keypadlanguage", () => {
      if (current !== "keypad") return;
      const lang = doc.querySelector("#pad [aria-checked=true]")?.dataset.id;
      const route = routeFor("keypad", lang);
      if (!lang || !route) return;
      mountedRoute = route.hash;
      history.replaceState(null, "", location.pathname + location.search + route.hash);
      window.dispatchEvent(new CustomEvent("keypadlanguage", { detail: lang }));
    });
    callbackChange();
  } else if (current === "connect") {
    doc.querySelector("#languages")?.addEventListener("click", () => {
      const selected = doc.querySelector("#languages [aria-pressed=true]")?.lang;
      const route = routeFor("connect", selected);
      if (route) {
        mountedRoute = route.hash;
        history.replaceState(null, "", location.pathname + location.search + route.hash);
      }
    });
  }
}
function loadTool(next, anchor, target, id) {
  const frame = document.createElement("iframe");
  frame.id = id;
  frame.title = tools.get(next.name);
  frame.src = next.path + anchor;
  frame.addEventListener("load", () => prepare(frame, next));
  target.append(frame);
  return frame;
}
function mount(next, anchor = "") {
  if (menu.open) menu.close();
  const active = !!next;
  if (active) {
    byId("audio").pause();
    window.dispatchEvent(new Event("toolchange"));
  }
  mountedRoute = next?.hash ?? "";
  const wasOpen = !!current;
  current = next?.name ?? "";
  notice.hidden = true;
  document.body.classList.toggle("using-tool", active);
  shell.hidden = back.hidden = title.hidden = !active;
  document.querySelector(".skip").href = active ? "#workspace-frame" : "#main";
  document.title = active ? tools.get(next.name) + " · Trunk Call" : originalTitle;
  title.textContent = active ? tools.get(next.name) : "";
  for (const a of menu.querySelectorAll("a")) {
    const path = new URL(a.href).pathname;
    if (active && (path === "/" + current + ".html" || path === "/" + current)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  shell.removeAttribute("aria-busy");
  slot.replaceChildren();
  shell.classList.toggle("docked", current === "keypad");
  if (keypad && current !== "keypad") {
    hush(padDoc());
    keypad.id = "standby-keypad";
    if (panel.open) panel.close();
  }
  if (!active) {
    if (wasOpen) {
      const dest = anchor && document.getElementById(anchor.slice(1));
      if (dest) dest.scrollIntoView();
      else scrollTo({ top: restoreY, behavior: "instant" });
      (origin?.getClientRects().length ? origin : explore).focus({ preventScroll: true });
    }
    return;
  }
  if (current === "keypad" && keypad && padDoc()?.getElementById("pad")?.childElementCount) {
    keypad.id = "workspace-frame";
    if (!panel.open) panel.show();
    const url = new URL(next.path + anchor, location.origin);
    const detail = { lang: url.searchParams.get("lang"), train: url.searchParams.get("sample") === "train" };
    padDoc().dispatchEvent(new CustomEvent("keypadroute", { detail }));
    const dest = padDoc().getElementById(url.hash.slice(1));
    if (dest?.id === "journey") dest.click();
    else if (dest) dest.scrollIntoView();
    else keypad.contentWindow.scrollTo({ top: 0, behavior: "instant" });
  } else {
    shell.setAttribute("aria-busy", "true");
    if (current === "keypad") {
      keypad?.remove();
      keypad = loadTool(next, anchor, panel, "workspace-frame");
      if (!panel.open) panel.show();
    } else loadTool(next, anchor, slot, "workspace-frame");
  }
  scrollTo({ top: 0, behavior: "instant" });
  back.focus({ preventScroll: true });
}
explore.addEventListener("click", () => menu.showModal());
byId("catalog-close").onclick = () => menu.close();
menu.addEventListener("click", (e) => {
  if (e.target === menu) {
    const r = menu.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) menu.close();
  }
});
back.onclick = () => navigate(null);
document.addEventListener("click", follow);
document.addEventListener("keydown", keydown);
window.addEventListener("popstate", () => {
  const next = fromHash();
  if (!current && !next) return;
  if (next && next.hash === mountedRoute) return;
  if (floating() || liveCall() || dirtyStudy()) {
    const anchor = next ? "" : location.hash;
    history.pushState(null, "", location.pathname + location.search + mountedRoute);
    if (floating()) returnToTool();
    else if (liveCall()) message(busyNote());
    else askToLeave(next, null, anchor);
    return;
  }
  if (!current) {
    restoreY = scrollY;
    origin = homeButton;
  }
  mount(next, next ? "" : location.hash);
});
const initial = fromHash();
if (initial) mount(initial);
// A reload outside the keypad should rejoin a pending callback. A new visitor
// with no task never opens the standby socket. No request or ID is persisted.
try {
  if (!keypad && sessionStorage.getItem("trunk.awaiting-ring") === "1")
    keypad = loadTool(routeFor("keypad"), "", panel, "standby-keypad");
} catch {
  // Storage can be disabled. Navigation in this document still works.
}
