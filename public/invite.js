const $ = (id) => document.getElementById(id);
const show = (text, warning = false) => {
  $("status").textContent = text;
  $("status").classList.toggle("warn", warning);
};
const post = (path, body) =>
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
async function refresh() {
  const info = await (await fetch("/api/info", { cache: "no-store" })).json();
  $("unlock").hidden = !info.inviteRequired;
  $("controls").hidden = !info.invited;
  if (info.invited) {
    $("title").textContent = "You're invited";
    $("intro").textContent =
      "End live access before handing this device to someone else. This closes active calls in this session. Cancel any outstanding tasks separately on the keypad.";
    if (!info.ready)
      return show(
        "Your invitation is active. Live web calls are unavailable on this installation. Try the free demo below.",
        true,
      );
    show(
      info.dailyLimitReached
        ? "Today's live budget has been reached."
        : info.webCallRupees
          ? "Estimated spending limit of ₹" +
            info.webCallRupees +
            " per call. Work already submitted may incur additional charges."
          : "Live access is active.",
    );
  } else if (!info.inviteRequired) {
    $("title").textContent = "No invitation needed";
    $("controls").hidden = false;
    $("logout").hidden = true;
    show(
      info.ready
        ? "Live service is configured on this installation."
        : "This installation is running without a provider key.",
    );
  } else show("An invitation is only needed for live service.");
}
$("unlock").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submit = $("unlock").querySelector("button");
  submit.disabled = true;
  try {
    const response = await post("/api/invite", { code: $("code").value });
    $("code").value = "";
    if (response.ok) {
      const check = await (await fetch("/api/info", { cache: "no-store" })).json();
      if (check.invited) return location.replace("/keypad.html");
      return show("Session unavailable. Please allow site cookies and use HTTPS.", true);
    }
    show(
      response.status === 429
        ? "Too many attempts. Try again in ten minutes."
        : "Invitation not recognized. Please check it with the team.",
      true,
    );
  } catch {
    show("Could not reach the operator. Please try again.", true);
  } finally {
    submit.disabled = false;
  }
});
$("enrol").onsubmit = async (e) => {
  e.preventDefault();
  const body = { code: $("pass").value, number: $("mobile").value };
  $("pass").value = "";
  $("mobile").value = "";
  try {
    const r = await post("/phone/invite", body);
    if (r.ok) {
      $("phone").open = false;
      return show("Incoming calls enabled for two hours. You can now dial the private line.");
    }
    show(
      r.status === 429
        ? "Please wait and try again."
        : "Check your number and invitation, or ask the team if the phone line is available.",
      true,
    );
  } catch {
    show("Unable to reach the phone service.", true);
  }
};
$("logout").onclick = async () => {
  try {
    if ((await post("/api/logout", {})).ok) return location.replace("/");
  } catch {}
  show("Could not end access. Reconnect and try again.", true);
};
refresh().catch(() => show("Service unavailable. Please try again.", true));
