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
]);
const langs = new Set("te hi en ta kn ml mr gu bn pa od".split(" "));
const byId = (id) => document.getElementById(id);
const shell = byId("workspace"),
  slot = byId("workspace-content"),
  back = byId("workspace-home");
const title = byId("workspace-title"),
  notice = byId("workspace-notice");
const menu = byId("tool-menu"),
  explore = byId("desk-switch"),
  sample = byId("demo");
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
const fromHash = () => {
  if (entries.has(location.hash.slice(1))) return entry(location.hash.slice(1));
  const m = /^#([a-z-]+)(?:\/([a-z]{2}))?$/.exec(location.hash);
  return m ? routeFor(m[1], m[2]) : null;
};
function message(text) {
  clearTimeout(timer);
  notice.textContent = text;
  notice.hidden = false;
  timer = setTimeout(() => {
    notice.hidden = true;
  }, 4300);
}
function liveCall() {
  return current === "keypad" && !!slot.firstElementChild?.contentDocument?.querySelector("#end:enabled");
}
function navigate(next, target, anchor = "") {
  if (liveCall()) {
    menu.close();
    message("End your call on the keypad before leaving.");
    return;
  }
  if (!current && next) {
    restoreY = scrollY;
    origin = menu.open || sample.open ? explore : target;
  }
  if (menu.open) menu.close();
  if (sample.open) sample.close();
  if (!current && !next) return;
  const hash = next?.hash ?? (anchor || "");
  if (location.hash !== hash) history.pushState(null, "", location.pathname + location.search + hash);
  mount(next, anchor);
}
function keydown(event) {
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
    slot.firstElementChild?.focus();
    return;
  }
  if (!href || href.startsWith("#")) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.protocol !== location.protocol) return;
  if (url.pathname === "/" || url.pathname === "/index.html") {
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
  if (url.hash && !/^#(?:tasks|handset|participate|pickup|examples|results|demo|home|about)$/.test(url.hash)) return;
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
  shell.removeAttribute("aria-busy");
  doc.addEventListener("click", follow);
  doc.addEventListener("keydown", keydown);
  doc.documentElement.dataset.tool = current;
  const css = doc.createElement("link");
  css.rel = "stylesheet";
  css.href = "/in-workspace.css";
  doc.head.append(css);
  if (current === "connect") {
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
function mount(next, anchor = "") {
  if (menu.open) menu.close();
  if (byId("menu-toggle").getAttribute("aria-expanded") === "true") byId("menu-toggle").click();
  const active = !!next;
  if (active) {
    if (sample.open) sample.close();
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
  if (!active) {
    if (wasOpen) {
      const dest = anchor && document.getElementById(anchor.slice(1));
      if (dest) dest.scrollIntoView();
      else scrollTo({ top: restoreY, behavior: "instant" });
      (origin?.getClientRects().length ? origin : explore).focus({ preventScroll: true });
    }
    return;
  }
  shell.setAttribute("aria-busy", "true");
  const frame = document.createElement("iframe");
  frame.id = "workspace-frame";
  frame.title = tools.get(next.name);
  frame.src = next.path + anchor;
  frame.addEventListener("load", () => prepare(frame, next));
  slot.append(frame);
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
  if (liveCall()) {
    history.replaceState(null, "", location.pathname + location.search + mountedRoute);
    message("End your call on the keypad before leaving.");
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
