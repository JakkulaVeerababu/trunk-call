import { dateIST, estimate, instructions, plan, readBook, settlement } from "./harvest.model.js";

const $ = (id) => document.getElementById(id),
  value = (id) => $(id).value,
  number = (id) => $(id).valueAsNumber;
const money = (n) => "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const paisa = (id) => Math.round(number(id) * 100);
const key = "trunk.harvest.1",
  draftKey = "trunk.harvest.review";
let current = null,
  sample = false,
  saleId = null;
const route = (id) => ({ place: value(id), fare: number(id + "-fare"), fee: paisa(id + "-fee") });
function entry() {
  return plan({
    date: value("date"),
    crop: value("crop"),
    kg: number("kg"),
    target: number("target"),
    bid: paisa("bid"),
    charges: paisa("charges"),
    first: route("first"),
    second: route("second"),
  });
}
function say(text) {
  $("message").textContent = text;
  $("message").hidden = !text;
  if (text) $("message").scrollIntoView({ block: "nearest" });
}
function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function action(parent, text, run) {
  const b = node("button", text);
  b.type = "button";
  b.onclick = run;
  parent.append(b);
  return b;
}
const nextDay = () => dateIST(Date.now() + 86400000);
function reset() {
  current = null;
  sample = false;
  $("review").hidden = true;
  $("empty").hidden = false;
  $("save").disabled = true;
  $("consent").checked = false;
  $("math").textContent = "";
  $("rate").value = "";
  $("destination").value = "first";
  say("");
}
$("date").min = dateIST();
$("date").max = dateIST(Date.now() + 180 * 86400000);
$("date").defaultValue = nextDay();
$("crop-form").onreset = reset;
$("crop-form").oninput = reset;
function fill(p, example = false) {
  reset();
  sample = example;
  for (const id of ["crop", "kg", "target"]) $(id).value = p[id];
  $("date").value = p.date >= dateIST() ? p.date : nextDay();
  $("bid").value = p.bid / 100;
  $("charges").value = p.charges / 100;
  for (const id of ["first", "second"]) {
    $(id).value = p[id].place;
    $(id + "-fare").value = p[id].fare;
    $(id + "-fee").value = p[id].fee / 100;
  }
}
$("example").onclick = () => {
  fill(
    {
      date: nextDay(),
      crop: "Tomato",
      kg: 500,
      target: 500,
      bid: 2900,
      charges: 0,
      first: { place: "Chittoor, Chittoor, Andhra Pradesh", fare: 1400, fee: 200 },
      second: { place: "Madanapalle, Annamayya, Andhra Pradesh", fare: 600, fee: 0 },
    },
    true,
  );
  $("crop-form").requestSubmit();
};
function quote() {
  if (!current) return;
  try {
    const r = estimate(current, { option: value("destination"), rate: paisa("rate") });
    $("math").textContent =
      money(r.net) +
      " after commission and freight. " +
      (r.delta === 0
        ? "Same as pickup. "
        : money(Math.abs(r.delta)) + (r.delta > 0 ? " more than pickup. " : " less than pickup. ")) +
      (r.meets ? "Target met. " : "Target missed. ") +
      (r.maxFare < 0
        ? "Even a free ride misses your target."
        : "Highest whole-rupee fare for this target is " + money(r.maxFare * 100) + ".");
  } catch (e) {
    say(e.message);
  }
}
$("quote").onsubmit = (e) => {
  e.preventDefault();
  quote();
};
$("quote").oninput = () => {
  $("math").textContent = "";
};
function buttonDraft(label, text) {
  if (!text) return;
  const details = node("details", "");
  details.append(node("summary", label), node("p", text));
  action(details, "Review on keypad →", () => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ text, at: Date.now() }));
      location.assign("/keypad.html#harvest");
    } catch {
      say("Your browser blocked this handoff. Copy the draft into the keypad.");
    }
  });
  $("drafts").append(details);
}
$("crop-form").onsubmit = (e) => {
  e.preventDefault();
  try {
    const p = entry(),
      r = estimate(p),
      d = instructions(p);
    current = p;
    $("review").hidden = false;
    $("empty").hidden = true;
    $("sample").hidden = !sample;
    $("summary").textContent = p.date + " · " + p.kg + " kg · " + p.crop;
    $("goal").textContent = money(r.goal);
    $("pickup").textContent = money(r.pickup) + " pickup + " + money(p.target * 100) + " extra";
    $("destination").options[0].textContent = p.first.place;
    $("destination").options[1].textContent = p.second.place;
    $("drafts").replaceChildren();
    buttonDraft("Check current prices for both markets", d.draft);
    buttonDraft("Check rain at the first market", d.weather);
    buttonDraft("Request an 8 AM harvest reminder", d.reminder);
    if (!d.weather)
      $("drafts").append(node("p", "Reopen this plan the day before harvest for a rain check and reminder."));
    $("terms").textContent = d.pickup;
    $("alert").textContent =
      d.alert || "Offer alerts are for today or tomorrow. Review a fresh comparison before your cutoff.";
    if (sample) {
      $("rate").value = 34;
      quote();
    }
    $("save").disabled = !$("consent").checked;
    say("");
    $("review").scrollIntoView({ block: "nearest" });
  } catch (err) {
    reset();
    say(err.message);
  }
};
function data() {
  const raw = localStorage.getItem(key);
  if (raw === null) return [];
  const book = readBook(JSON.parse(raw));
  if (JSON.stringify(book) !== raw) save(book);
  return book;
}
function save(entries) {
  if (entries.length) localStorage.setItem(key, JSON.stringify(entries));
  else localStorage.removeItem(key);
}
function bookAction(run) {
  try {
    run(data());
    render();
  } catch (err) {
    say(
      err instanceof Error && err.name === "Error"
        ? err.message
        : "Storage unavailable. Try a personal browser or use the planner without saving.",
    );
  }
}
$("consent").onchange = () => {
  $("save").disabled = !current || !$("consent").checked;
};
$("save").onclick = () =>
  bookAction((entries) => {
    if (!current || !$("consent").checked) return;
    if (entries.length >= 24) throw new Error("Remove an older record before adding a new one.");
    if (entries.some((r) => JSON.stringify(r.plan) === JSON.stringify(current) && !r.sale))
      throw new Error("This plan is already in your notebook.");
    save([{ id: crypto.randomUUID(), at: Date.now(), plan: current }, ...entries]);
    $("consent").checked = false;
    $("save").disabled = true;
    say("Saved to this browser. No call has been scheduled.");
  });
function cancelSale() {
  saleId = null;
  $("complete").hidden = true;
  $("sold").reset();
}
$("back").onclick = cancelSale;
$("sold").onsubmit = (e) => {
  e.preventDefault();
  bookAction((entries) => {
    const r = entries.find((x) => x.id === saleId);
    if (!r || r.sale) throw new Error("This harvest is unavailable or already recorded.");
    const sale = { kg: number("accepted"), rate: paisa("actual"), charges: paisa("paid") };
    settlement(r.plan, sale);
    r.sale = sale;
    save(entries);
    cancelSale();
    say("Sale recorded on this device.");
  });
};
$("forget").onclick = () => {
  if (confirm("Erase all saved harvests and sales in this browser?")) {
    localStorage.removeItem(key);
    cancelSale();
    $("crop-form").reset();
    render();
  }
};
function render() {
  const list = $("book");
  list.replaceChildren();
  const entries = data();
  $("forget").hidden = entries.length === 0;
  for (const r of entries) {
    const p = r.plan,
      card = node("article", ""),
      buttons = node("div", "");
    buttons.className = "row";
    card.append(
      node("h3", p.date + " · " + p.kg + " kg · " + p.crop),
      node(
        "p",
        p.first.place.split(",")[0] +
          " / " +
          p.second.place.split(",")[0] +
          " · Fares " +
          money(100 * p.first.fare) +
          " / " +
          money(100 * p.second.fare),
      ),
    );
    if (r.sale) {
      const actual = settlement(p, r.sale),
        gap = actual - estimate(p).goal;
      card.append(
        node(
          "p",
          "Reported net " +
            money(actual) +
            " · " +
            (gap === 0
              ? "Exactly on target."
              : money(Math.abs(gap)) + (gap < 0 ? " below" : " above") + " your target."),
        ),
      );
    } else
      action(buttons, "Record sale", () => {
        cancelSale();
        saleId = r.id;
        $("complete").hidden = false;
        $("accepted").max = p.kg;
        $("accepted").value = p.kg;
        $("close-title").textContent = p.crop + " · " + p.date;
        $("accepted").focus();
      });
    action(buttons, "Reuse inputs", () => {
      fill(p);
      $("date").focus();
      say("Review the date and every price before building a new plan.");
    });
    action(buttons, "Delete", () => {
      if (confirm("Delete this plan and any linked sale?"))
        bookAction((items) => {
          save(items.filter((x) => x.id !== r.id));
          if (saleId === r.id) cancelSale();
        });
    }).className = "link";
    card.append(buttons);
    list.append(card);
  }
}
try {
  render();
} catch {
  $("forget").hidden = false;
  say("Storage unavailable. You can still build a plan without saving.");
}
window.addEventListener("pagehide", () => {
  cancelSale();
  $("crop-form").reset();
  $("book").replaceChildren();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) bookAction(() => {});
});
