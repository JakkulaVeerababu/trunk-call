const $ = (id) => document.getElementById(id);
$("review").hidden = location.hash !== "#review";
function make(tag, text = "", style = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (style) node.className = style;
  return node;
}
const info = (text) => make("p", text, "thin");
const notice = (text) => make("p", text, "notice");
const money = (p) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const date = (t) =>
  new Date(t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
function demo() {
  const fields = Array.from($("example").querySelectorAll("input"));
  const out = $("preview");
  if (!fields.every((i) => i.validity.valid)) {
    out.textContent = "Enter a fare and three positive whole weights.";
    return;
  }
  const [rupees, ...weights] = fields.map((i) => i.valueAsNumber);
  const fare = Math.round(rupees * 100);
  const total = weights.reduce((s, w) => s + w, 0);
  const shares = weights.map((w) => Math.floor((w * fare) / total));
  const left = fare - shares.reduce((s, n) => s + n, 0);
  const order = weights.map((w, i) => ({ i, remainder: (w * fare) % total })).sort((a, b) => b.remainder - a.remainder);
  for (const { i } of order.slice(0, left)) shares[i]++;
  out.replaceChildren(
    ...shares.map((n, i) => {
      const block = make("div", ["Your share", "2nd share", "3rd share"][i], "stat");
      block.append(make("strong", money(n)));
      return block;
    }),
  );
}
$("example").oninput = demo;
demo();

let token = "",
  view,
  page = "trips",
  busy = false,
  session = 0;
let pending;
const original = [$("title").textContent, $("intro").textContent];
function message(text, error = false) {
  const node = $("message");
  node.textContent = text;
  node.hidden = !text;
  node.classList.toggle("warn", error);
  if (text) node.scrollIntoView({ block: "nearest" });
}
function signOut() {
  session++;
  pending?.abort();
  clearTimeout(expiry);
  clearTimeout(hidePass);
  token = "";
  view = undefined;
  busy = false;
  page = "trips";
  $("login").reset();
  $("welcome").hidden = false;
  $("desk").hidden = true;
  $("budget").textContent = "";
  $("content").replaceChildren();
  [$("title").textContent, $("intro").textContent] = original;
  message("");
}
let expiry, hidePass;
async function send(input, success = "") {
  if (busy) return;
  busy = true;
  const originalSession = session;
  const controller = new AbortController();
  pending = controller;
  const timer = setTimeout(() => controller.abort(), 15000);
  message("Checking the desk…");
  try {
    const res = await fetch("/api/cooperative", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(input),
      cache: "no-store",
      signal: controller.signal,
      redirect: "error",
    });
    const data = await res.json();
    if (session !== originalSession) return;
    if (!res.ok) {
      if (res.status === 401) signOut();
      message(data.problem || "Please check your request.", true);
      return;
    }
    if (input.action === "pass") {
      showPass(data);
      message("");
      return;
    }
    view = data;
    $("login").reset();
    $("welcome").hidden = true;
    $("desk").hidden = false;
    $("title").textContent = data.name;
    $("intro").textContent =
      (data.account.coordinator ? "Coordinator" : "Member") +
      " · " +
      data.account.id +
      (data.family
        ? " · Private family desk. No public bulletin. Only you can see your own sale records."
        : " · Public phone bulletin " +
          data.bulletin +
          ". Say “cooperative offers " +
          data.bulletin +
          "” or “cooperative trucks " +
          data.bulletin +
          "” on the phone line.");
    $("budget").textContent =
      data.quota.used +
      " of " +
      data.quota.limit +
      " sponsored requests used today across the group. Joining a truck, asking for help or sending a family task uses one.";
    render();
    message(success);
  } catch {
    if (session === originalSession)
      message("Connection interrupted. Refresh the desk before repeating a change.", true);
  } finally {
    clearTimeout(timer);
    if (session === originalSession) busy = false;
  }
}
$("login").onsubmit = (event) => {
  event.preventDefault();
  if (busy) return;
  token = $("code").value.trim();
  if (location.hash === "#review") page = "requests";
  send({ action: "view" });
};
$("refresh").onclick = () => send({ action: "view" }, "Desk refreshed.");
$("logout").onclick = signOut;
window.addEventListener("pagehide", signOut);
for (const tab of document.querySelectorAll("[data-page]"))
  tab.onclick = () => {
    if (!busy && tab.dataset.page !== page) {
      page = tab.dataset.page;
      message("");
      render();
    }
  };

function button(text, run, loud = false) {
  const b = make("button", text, loud ? "loud" : "");
  b.type = "button";
  b.onclick = run;
  return b;
}
function action(text, input, success, confirmText = "") {
  const nonce = crypto.randomUUID();
  return button(text, () => {
    if (!confirmText || window.confirm(confirmText)) send({ ...input, nonce }, success);
  });
}
function panel(title) {
  const card = make("section", "", "card"),
    body = make("div", "", "pad");
  card.append(make("h2", title, "cap serial"), body);
  $("content").append(card);
  return body;
}
function form(parent, input, title, success) {
  const f = make("form", "", "stack");
  f.setAttribute("autocomplete", "off");
  const submit = make("button", title, "loud");
  let nonce = crypto.randomUUID();
  f.oninput = () => {
    nonce = crypto.randomUUID();
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    const result = { ...input, nonce };
    for (const field of f.elements) {
      if (!field.name) continue;
      result[field.name] =
        field.type === "checkbox"
          ? field.checked
          : field.type === "number"
            ? Math.round(field.valueAsNumber * Number(field.dataset.scale))
            : field.type === "datetime-local"
              ? Date.parse(field.value + "+05:30")
              : field.value.trim();
    }
    send(result, success);
  };
  f.append(submit);
  parent.append(f);
  function append(el) {
    f.insertBefore(el, submit);
  }
  return {
    line: (text) => append(info(text)),
    field: (name, caption, kind = "text", options = {}) => {
      const label = make("label", caption, kind === "checkbox" ? "check" : "");
      const field = make(kind === "select" ? "select" : "input");
      field.name = name;
      field.required = !options.optional;
      if (kind === "select") {
        for (const [v, t] of Object.entries(options)) field.append(new Option(t, v));
      } else if (kind === "money" || kind === "kg") {
        field.type = "number";
        field.min = options.min ?? (kind === "money" ? 0.01 : 1);
        field.max = options.max ?? (kind === "money" ? 1000000 : 100000);
        field.step = kind === "money" ? 0.01 : 1;
        field.dataset.scale = kind === "money" ? 100 : 1;
        field.inputMode = kind === "money" ? "decimal" : "numeric";
      } else {
        field.type = kind;
        if (kind === "text") field.maxLength = options.max ?? 48;
        if (kind === "date") {
          field.min = options.min;
          field.max = options.max;
        }
        if (kind === "datetime-local") {
          const local = (t) => new Date(t + 19800000).toISOString().slice(0, 16);
          field.min = local(Date.now() + 120000);
          field.max = local(Date.now() + options.days * 86400000);
        }
      }
      if (kind === "checkbox") label.prepend(field);
      else label.append(field);
      append(label);
      return field;
    },
  };
}
function post(parent, title) {
  const article = make("article", "", "post");
  article.append(make("h3", title));
  parent.append(article);
  return article;
}
function publish(f, days) {
  f.field("until", "Close at (IST, within " + days + " days)", "datetime-local", { days });
  f.field("checked", "I checked these terms with the source and have permission to share them.", "checkbox");
  if (!view.family)
    f.field(
      "spoken",
      "Also publish on the public phone bulletin. Anyone with its number can hear this listing.",
      "checkbox",
      { optional: true },
    );
}
function visibility(t) {
  return info((t.spoken ? "Public phone bulletin enabled" : "Members only") + " · Closes " + date(t.until));
}
function trips(admin) {
  const list = panel("Proposed trips");
  const open = view.trips.filter((t) => t.until > Date.now());
  if (!open.length) list.append(info("No active truck proposals. Refresh to check for new routes."));
  for (const t of open) {
    const p = post(list, t.from + " → " + t.to);
    p.append(
      make("p", money(t.fare) + " total · " + t.taken + " of " + t.capacity + " kg · " + t.members + " members"),
      visibility(t),
    );
    const ref = { id: t.id, revision: t.revision };
    for (const load of t.loads) {
      p.append(
        notice(
          (admin ? load.member : "Your load") +
            " · " +
            load.kg +
            " kg · " +
            money(load.share) +
            (load.approved ? " · Approved" : " · Awaiting approval"),
        ),
      );
    }
    if (t.agreed) p.append(info("The group agreed on the shares. Arrange transport directly with the coordinator."));
    if (admin) {
      if (t.allApproved && !t.agreed)
        p.append(
          action("Confirm group shares", { ...ref, action: "agree" }, "Shares confirmed. No truck has been booked."),
        );
      p.append(
        action(
          "Cancel proposal",
          { ...ref, action: "cancel" },
          "Proposal closed.",
          "Remove this proposal for all members?",
        ),
      );
    } else if (t.loads.length) {
      const load = t.loads[0];
      if (!load.approved) {
        const f = form(
          p,
          { ...ref, action: "approve", share: load.share },
          "Approve " + money(load.share),
          "Your share is approved for this load.",
        );
        f.field("consent", "I agree to this estimate. I’ll review the fare again if the load changes.", "checkbox");
      }
      p.append(
        action(
          "Withdraw load",
          { ...ref, action: "leave" },
          "Load withdrawn. The group must approve the new shares.",
          "Withdraw your load and reset all shares?",
        ),
      );
    } else if (!t.agreed && t.taken < t.capacity && t.members < 40) {
      const f = form(
        p,
        { ...ref, action: "join" },
        "Request a share",
        "Review your share and approve if it works for you.",
      );
      f.field("kg", "Whole kilograms to load", "kg", { max: t.capacity - t.taken });
      f.field("consent", "Share my weight and member ID with the coordinator. Others see group totals.", "checkbox");
    }
  }
  if (admin) {
    const f = form(panel("Propose a truck"), { action: "trip" }, "Publish proposal", "Truck proposal posted.");
    f.field("from", "Pickup area");
    f.field("to", "Destination market");
    f.field("capacity", "Total capacity (kg)", "kg");
    f.field("fare", "Total fare including charges (₹)", "money");
    publish(f, 7);
  } else {
    const note = panel("How sharing works");
    note.append(
      notice("You pay a share proportional to the weight you add. A new load or withdrawal resets every approval."),
      info(
        "At least two members must approve. The coordinator can confirm shares after everyone approves. Check the final arrangement with them before travelling.",
      ),
    );
  }
}
function offers(admin) {
  const list = panel("Current offers and prices");
  const open = view.offers.filter((o) => o.until > Date.now());
  if (!open.length) list.append(info("No current prices. Check again after the coordinator posts a listing."));
  for (const o of open) {
    const p = post(list, o.crop + " · " + o.grade + " · " + money(o.paise) + "/kg");
    p.append(
      make("p", (o.kind === "price" ? "Local price" : "Buyer offer") + " · " + o.area + " · " + o.source),
      info("Checked by coordinator " + o.author + " on " + date(o.created)),
      visibility(o),
    );
    if (admin)
      p.append(
        action(
          "Withdraw",
          { action: "withdraw", id: o.id },
          "Listing withdrawn.",
          "Withdraw this listing immediately?",
        ),
      );
  }
  const side = panel(admin ? "New listing" : "Check the terms");
  if (admin) {
    const f = form(side, { action: "offer" }, "Post listing", "Listing published.");
    f.field("kind", "Listing type", "select", { price: "Local price", buyer: "Buyer offer" });
    f.field("crop", "Crop", "text", { max: 32 });
    f.field("grade", "Variety or grade", "text", { max: 24 });
    f.field("area", "Area");
    f.field("source", "Source or buyer organisation");
    f.field("paise", "Gross rate per kilogram (₹)", "money", { max: 10000 });
    publish(f, 2);
  } else {
    side.append(
      notice(
        "These are coordinator reports. Confirm the accepted weight, grade, pickup and deductions with the source before making a decision.",
      ),
      info("Use the Help desk to ask the coordinator about an offer. No sale is arranged here."),
    );
  }
}
function erase(kind, id) {
  return action(
    "Delete",
    { action: "erase", kind, id },
    "Entry removed.",
    "Delete this entry from the cooperative desk?",
  );
}
function requests(admin) {
  const list = panel(admin ? "Member questions" : "Your questions");
  if (!view.requests.length) list.append(info("No questions yet."));
  for (const r of view.requests) {
    const p = post(list, r.topic);
    p.append(info((admin ? r.member + " · " : "") + date(r.created)), make("p", r.note));
    if (r.review) {
      p.append(
        notice(
          "Human review · " +
            {
              requested: "Waiting for coordinator",
              checking: "Being checked",
              answered: "Reply ready",
              resolved: "Member confirmed help",
            }[r.review],
        ),
      );
      if (admin && r.review === "requested")
        p.append(action("Take this review", { action: "takeReview", id: r.id }, "Assigned to your desk."));
      if (admin && r.review === "checking") {
        const f = form(p, { action: "reply", id: r.id }, "Return answer", "Member can now read or hear your reply.");
        f.field("reply", "What did you find?", "text", { max: 140 });
        f.field("source", "Source or person’s role, without contact details", "text", { max: 70 });
      }
      if (r.reply)
        p.append(make("p", r.reply), info("Coordinator’s source · " + r.source + " · " + date(r.reviewedAt)));
      if (!admin) {
        if (r.review === "answered")
          p.append(
            action(
              "This helped",
              { action: "resolveReview", id: r.id, consent: true },
              "Thank you. Review closed.",
              "Mark this review as helpful?",
            ),
          );
        p.append(erase("request", r.id));
      }
      continue;
    }
    if (r.reply) p.append(notice("Coordinator · " + r.reply));
    else if (admin) {
      const f = form(p, { action: "reply", id: r.id }, "Send reply", "Reply saved to this member’s desk.");
      f.field("reply", "Short reply", "text", { max: 140 });
    } else p.append(info("Waiting for a reply. Refresh this page to check again."));
    if (!admin) p.append(erase("request", r.id));
  }
  const side = panel(admin ? "Reply privately" : "Ask a coordinator");
  if (admin)
    side.append(
      info(
        "Only this coordinator and the member can see the request. Messages expire after 14 days. Never ask for identity, bank or phone details.",
      ),
    );
  else {
    if (!view.family) {
      side.append(make("h3", "Request human review"));
      const review = form(
        side,
        { action: "review" },
        "Request review",
        "Sent privately. Check this desk for your reply.",
      );
      review.line(
        "Ask your cooperative coordinator to verify a missing price or another decision. One sponsored request. No transcript is attached. Replies are not guaranteed.",
      );
      review.field("topic", "What needs checking?", "select", {
        "Market price": "Market price",
        Transport: "Transport",
        "Buyer offer": "Buyer offer",
        Harvest: "Harvest",
        Scheme: "Scheme",
      });
      review.field("note", "Crop, area and question in words only", "text", { max: 140 });
      review.field("consent", "Share these details and my member ID for up to 14 days.", "checkbox");
      side.append(make("h3", "General question"));
    }
    const f = form(side, { action: "request" }, "Ask for help", "Question sent. Check this desk later for the reply.");
    f.field("topic", "Topic", "select", {
      "Buyer offer": "Buyer offer",
      Transport: "Transport",
      "Market price": "Market price",
      Scheme: "Scheme",
    });
    f.field("note", "Short question in words only", "text", { max: 140 });
    f.line(
      "Up to 140 characters. Avoid contact details, links and personal information. Questions and replies expire after 14 days.",
    );
    f.field("consent", "Send my question and member ID to the coordinator.", "checkbox");
  }
}
function sales(admin) {
  if (view.family && admin) {
    panel("Family privacy").append(
      info("Each member can review or delete their own sales. The coordinator cannot access them."),
    );
    return;
  }
  const list = panel((admin ? "Group results" : "Your results") + " · Last 30 days");
  for (const [label, data] of view.family
    ? [["Self-reported", view.reported]]
    : [
        ["Self-reported", view.reported],
        ["Coordinator reviewed", view.reviewed],
      ])
    list.append(
      notice(
        label +
          " · " +
          data.count +
          (data.median === null ? "" : " · Median absolute difference " + money(data.median)),
      ),
    );
  list.append(
    info(
      "The difference measures how far the estimate was from the recorded net." +
        (view.family ? "" : " Review means the coordinator reports comparing a receipt in person."),
    ),
  );
  for (const s of view.sales) {
    const p = post(list, s.crop + " · " + money(s.net) + " net");
    p.append(
      info((admin ? s.member + " · " : "") + date(s.created)),
      make("p", s.kg + " kg at " + money(s.paise) + "/kg less " + money(s.charges) + " in charges."),
      make("p", "Estimated " + money(s.expected) + " · Difference " + money(s.net - s.expected)),
    );
    if (s.witnessed) p.append(info("Coordinator checked a receipt on " + date(s.witnessed)));
    else if (admin) {
      const f = form(p, { action: "witness", id: s.id }, "Record review", "Review saved.");
      f.field("checked", "I compared the weight, rate and charges with a receipt and they match.", "checkbox");
    }
    if (!admin) p.append(erase("sale", s.id));
  }
  const side = panel(admin ? "Reviewing sales" : "Report a completed sale");
  if (admin)
    side.append(
      info(
        "No receipts are uploaded. Compare a receipt only with the member’s consent. Keep unconfirmed sales in the self-reported group.",
      ),
    );
  else {
    const f = form(side, { action: "sale" }, "Record sale", "Your sale has been added.");
    f.field("crop", "Crop", "text", { max: 32 });
    f.field("expected", "Original estimated net for the load (₹)", "money", { min: -1000000, max: 1000000000 });
    f.field("kg", "Accepted weight in whole kilograms", "kg");
    f.field("paise", "Actual rate per kg (₹)", "money", { max: 10000 });
    f.field("charges", "All charges (₹), including transport", "money", { min: 0 });
    f.field(
      "consent",
      view.family
        ? "Save this privately for 30 days. I can delete it earlier."
        : "Share this record and my member ID with the coordinator for 30 days. I can delete it earlier.",
      "checkbox",
    );
  }
}
function family(admin) {
  const titles = { Transport: "Check transport", "Market price": "Check market price", Scheme: "Check scheme details" };
  const labels = {
    pending: "Awaiting consent",
    accepted: "Accepted",
    declined: "Declined",
    done: "Reported done",
    withdrawn: "Withdrawn",
  };
  const list = panel(admin ? "Tasks for you" : "Your family requests");
  if (!view.errands.length) list.append(info("No family tasks yet."));
  for (const item of view.errands) {
    const p = post(list, titles[item.topic]);
    p.append(info((admin ? "Member " + item.member + " · " : "") + date(item.created)), notice(labels[item.state]));
    if (item.state !== "pending" && item.state !== "accepted") continue;
    const change = (next, title, ask) =>
      action(
        title,
        {
          action: "respond",
          id: item.id,
          state: item.state,
          next,
          consent: true,
        },
        "Updated. The other person can check the status on their desk.",
        ask,
      );
    const controls = make("div", "", "row");
    if (!admin)
      controls.append(change("withdrawn", "Withdraw", "Withdraw this request? Your coordinator can see the change."));
    else
      controls.append(
        item.state === "pending"
          ? change("accepted", "Accept", "Do you agree to check this personally? The member can see your decision.")
          : change("done", "Mark done", "Have you checked this and shared the result with the member?"),
        change("declined", "Decline", "Decline this request and let the member know on their desk?"),
      );
    p.append(controls);
  }
  const side = panel(admin ? "Your choice" : "Ask your family coordinator");
  side.append(
    info(
      "Only this member and the family coordinator see each task. Check back here or say “status” on a desk call. Records expire after 14 days.",
    ),
  );
  if (admin)
    side.append(
      info(
        "Accept a task only if you can help. Contact the member privately to agree on the details. Mark it done after you share the result.",
      ),
    );
  else {
    const f = form(
      side,
      { action: "delegate" },
      "Send request",
      "Request sent. Your coordinator can accept or decline.",
    );
    f.field("topic", "What should they check?", "select", titles);
    f.field("consent", "Share this task and my member ID with my family coordinator. Use one request.", "checkbox");
  }
  side.append(
    info(
      "This sends a request to the desk. It does not ring anyone, share sale records or grant access to your account.",
    ),
  );
}

function showPass(data) {
  const wrap = $("passForm");
  if (!wrap || !/^\d{8}$/.test(data.code)) return;
  const pass = notice(data.code.slice(0, 4) + " " + data.code.slice(4));
  pass.classList.add("one-use");
  pass.setAttribute("role", "status");
  const hide = () => {
    clearTimeout(hidePass);
    wrap.replaceChildren(info("Pass hidden. A new one replaces it."), button("Get a new pass", render));
  };
  wrap.replaceChildren(
    info("One-use pass · Expires " + date(data.expires) + " IST"),
    pass,
    info(
      "Call from that mobile in private. Say “open desk”, then speak the eight digits one by one. This display hides after two minutes.",
    ),
    button("Hide digits", hide),
  );
  hidePass = setTimeout(hide, 120000);
}

function voice(admin) {
  const side = panel("One call, one pass");
  if (admin && !view.family) {
    side.append(
      info(
        "Use your member account for private calls. To publish a public notice, select phone publication when creating a listing.",
      ),
    );
    return;
  }
  side.id = "passForm";
  const f = form(side, { action: "pass" }, "Show my one-use pass", "");
  f.field("number", "Indian mobile you will call from", "tel");
  f.line(
    "Valid for 15 minutes. Creating a new pass replaces the previous unused one. No text or call is sent. Your voice provider may retain audio and transcripts.",
  );
  f.field(
    "consent",
    "Allow private desk access for one call from this mobile with the pass. I’ll speak in private.",
    "checkbox",
  );
  const help = panel("What to say");
  help.append(
    notice("Open desk · డెస్క్ తెరువు · डेस्क खोलो"),
    info(
      "Call the Trunk Call line. Start with one of these phrases. Give only the temporary eight digits when prompted. Never say the long sign-in code.",
    ),
  );
  if (!admin) {
    help.append(
      info(
        "Say “trucks” to hear a route. Try “join 500” for 500 kg. Check the estimate before you confirm. Say “approve” or “leave” to review a change.",
      ),
      info("Say “history” for your recorded net compared with your estimate. Say “next” for another entry."),
    );
  }
  if (view.family)
    help.append(
      info(
        admin
          ? "Say “status” to hear a task, then “accept”, “decline” or “done”."
          : "Say “family price”, “family transport” or “family scheme”. Ask for “status” or say “withdraw”.",
      ),
    );
  help.append(
    info(
      "Changes require a separate “confirm”. Say “no” to skip. Say “stop” to close. Access ends after four minutes or when you hang up.",
    ),
  );
}

const decisions = {
  considering: "Considering the proposal",
  declined: "Declined",
  trial: "Agreed to a trial",
  renew: "Interested in renewing",
};
const shiftDay = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
function pilotPlan(ledger) {
  const card = panel("Test a sponsorship price");
  card.classList.add("pilot");
  card.append(
    info(
      "Plan one private pilot for 1–28 days in India. This records a hypothesis. It does not contact a partner, charge money or change the desk quota.",
    ),
  );
  if (!view.quota.limit) {
    card.append(notice("The group quota is paused. Set a positive allowance before planning a pilot."));
    return;
  }
  const f = form(
    card,
    { action: "pilotPlan" },
    "Save proposal",
    "Proposal saved. Record a response only after talking to the partner.",
  );
  const start = f.field("start", "First day · IST", "date", { min: ledger.earliest, max: ledger.latest });
  const end = f.field("end", "Last day · inclusive", "date", {
    min: ledger.earliest,
    max: shiftDay(ledger.latest, 27),
  });
  const unit = f.field("unit", "Price basis", "select", {
    "": "Select a unit",
    request: "Per sponsored request",
    period: "One fee for the pilot",
  });
  const price = f.field("pricePaise", "Proposed price per unit (₹)", "money");
  const count = f.field("proposed", "Proposed number of requests", "kg", { max: 28 * view.quota.limit });
  const preview = notice("");
  preview.setAttribute("role", "status");
  count.parentElement.after(preview);
  const update = () => {
    end.min = start.value || ledger.earliest;
    if (start.value) end.max = shiftDay(start.value, 27);
    const period = 1 + (end.valueAsNumber - start.valueAsNumber) / 86400000;
    const valid = start.validity.valid && end.validity.valid && period >= 1 && period <= 28;
    count.max = view.quota.limit * (valid ? period : 28);
    const total = Math.round(price.valueAsNumber * 100) * (unit.value === "request" ? count.valueAsNumber : 1);
    const complete = valid && unit.value && price.validity.valid && count.validity.valid;
    preview.textContent = !valid
      ? "Start on or after " + ledger.earliest + ". The first day must have no prior requests."
      : period +
        " days · capacity " +
        count.max +
        " requests. " +
        (!complete
          ? "Enter the price and volume to preview the proposal."
          : total > 100_000_000
            ? "Reduce the total to ₹10,00,000 or less."
            : "Proposed total " + money(total) + ".");
  };
  card.addEventListener("input", update);
  update();
}

function exportPilot(pilot) {
  if (!view?.account.coordinator || view.sponsor?.pilot !== pilot || busy) return;
  const record = {
    format: "trunk-call-pilot-v1",
    currency: "INR",
    amountUnit: "paise",
    timezone: "Asia/Kolkata",
    provenance:
      "Usage comes from this desk. Costs are operator allocations. Decisions and payments are coordinator reports without independent verification.",
    definitions:
      "Trial agreement and renewal interest are separate from payment. Modeled totals cap usage at proposed volume. Differences use assigned costs only.",
    review: pilot.review,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
  const link = make("a");
  link.href = url;
  link.download = "private-pilot-" + pilot.review.asOf + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function pilotReview(ledger) {
  const pilot = ledger.pilot;
  if (!pilot) return pilotPlan(ledger);
  const { review, id, revision } = pilot;
  const {
    plan,
    requests,
    covered,
    assignedPaise,
    unitCostPaise,
    modeledPaise,
    modeledDifferencePaise,
    paymentDifferencePaise,
  } = review;
  const { responses, payment } = plan,
    last = responses.at(-1);
  const ref = { pilotId: id, revision };
  const summary = panel("Private pilot · " + review.phase);
  summary.classList.add("pilot");
  summary.append(
    info(plan.start + " to " + plan.end + " inclusive · IST"),
    notice(requests + " requests recorded · " + plan.proposed + " proposed"),
    info(
      "Proposal · " +
        money(plan.pricePaise) +
        (plan.unit === "request" ? " per request" : " for the period") +
        " · " +
        money(review.proposedPaise) +
        " total at planned volume.",
    ),
    info(
      "Cost coverage · " +
        covered +
        " of " +
        requests +
        " requests." +
        (covered
          ? " Assigned " + money(assignedPaise) + " · " + money(unitCostPaise) + " per covered request."
          : " No costs assigned yet."),
    ),
  );
  const difference = (label, p) =>
    label +
    " · " +
    (p === 0 ? "matches assigned costs" : money(Math.abs(p)) + (p > 0 ? " over" : " short of") + " assigned costs");
  if (modeledPaise == null)
    summary.append(
      info("Cost comparison needs a closed period, at least one request and reviewed costs for every active day."),
    );
  else
    summary.append(
      info(
        "Modeled price at actual usage · " +
          money(modeledPaise) +
          (plan.unit === "request" ? " capped at the proposal." : ".") +
          " " +
          difference("Model", modeledDifferencePaise) +
          ".",
      ),
    );
  summary.append(
    info(
      "Assigned costs exclude any unallocated expenses. Modeled prices are estimates. No payments are processed here.",
    ),
  );
  const decision = post(summary, "Partner response");
  if (!last) decision.append(info("No partner response recorded."));
  for (const r of responses) decision.append(info(r.date + " · " + decisions[r.decision]));
  decision.append(
    notice(
      payment ? "Payment reported · " + money(payment.receivedPaise) + " on " + payment.date : "No payment reported.",
    ),
    info("Coordinator reports only. Trial approval and renewal interest do not establish a paid contract."),
  );
  if (paymentDifferencePaise != null)
    decision.append(info(difference("Reported payment", paymentDifferencePaise) + "."));
  const controls = make("div", "", "row");
  controls.append(
    button("Download private JSON", () => exportPilot(pilot)),
    action(
      "Remove pilot",
      { ...ref, action: "pilotErase", confirm: true },
      "Pilot removed. Desk usage is unchanged.",
      "Permanently remove the proposal, responses and payment report? Usage and cost allocations stay on the desk.",
    ),
  );
  summary.append(
    controls,
    info(
      "The desk removes this pilot on " + plan.expires + " IST. Keep any local copy private and delete it separately.",
    ),
  );

  const record = panel("Record partner feedback");
  record.classList.add("pilot");
  record.append(
    info(
      "Use a real conversation and the actual date. Keep all names, contact details, receipts and financial identifiers off the desk.",
    ),
  );
  const dates = { min: last?.date ?? plan.created, max: ledger.today };
  if (responses.length < 10) {
    const options = { "": "Select a response", ...decisions };
    if (last) delete options[last.decision];
    if (ledger.today <= plan.end || !requests || !responses.some((r) => r.decision === "trial")) delete options.renew;
    if (dates.min > plan.end) delete options.trial;
    const f = form(
      record,
      { ...ref, action: "pilotResponse" },
      "Record response",
      "Partner response recorded privately.",
    );
    f.field("decision", "Partner’s decision", "select", options);
    f.field("date", "Response date · IST", "date", dates);
    f.field("consent", "The partner gave this response and permitted this private record.", "checkbox");
    f.line("Renewal interest requires a completed trial with actual requests. Up to ten changes per pilot.");
  } else record.append(info("The ten-response limit has been reached."));
  if (!payment && ["trial", "renew"].includes(last?.decision)) {
    const part = make("details");
    part.append(make("summary", "Record an actual payment"));
    record.append(part);
    const f = form(
      part,
      { ...ref, action: "pilotPayment" },
      "Record payment report",
      "Payment report recorded. No funds were transferred.",
    );
    f.line(
      "One reviewed payment up to " +
        money(review.proposedPaise) +
        ". Do not enter promises or invoices awaiting payment.",
    );
    f.field("receivedPaise", "Amount actually received (₹)", "money", { max: review.proposedPaise / 100 });
    f.field("date", "Payment date · IST", "date", dates);
    f.field("reviewed", "I checked the payment outside Trunk Call and confirmed receipt.", "checkbox");
    f.field("consent", "The partner permitted this private payment record.", "checkbox");
  }
}

function sponsor() {
  const ledger = view.sponsor;
  if (!ledger || !view.account.coordinator) return;
  pilotReview(ledger);
  const overview = panel("Sponsored requests · Last 30 days");
  const money = (p) => (p == null ? "Awaiting reviewed costs" : "₹" + (p / 100).toFixed(2));
  overview.append(
    notice(ledger.requests + " requests · " + ledger.remaining + " left today"),
    info("Group cost assigned by the organiser · " + money(ledger.costPaise)),
    info("Cost per sponsored request · " + money(ledger.averagePaise)),
    info(
      "Cost coverage · " +
        ledger.billed +
        " of " +
        ledger.requests +
        " requests. Only closed days with entered costs count towards the average.",
    ),
    info(
      "A request is a truck join, a help request or a family task. Replies and agreed routes can relate to earlier days. These figures exclude unassigned costs and do not establish actual bookings or sales.",
    ),
  );
  const activity = panel("Activity by day · IST");
  for (const day of ledger.days) {
    const item = post(activity, day.day + " · " + day.used + " requests");
    item.append(
      info(day.join + " truck joins · " + day.help + " help requests · " + day.family + " family tasks"),
      info(
        day.tripAgreed +
          " route agreements · " +
          day.answered +
          " replies · " +
          day.familyDone +
          " family tasks reported done",
      ),
    );
    if (day.costPaise != null) item.append(info("Assigned cost · " + money(day.costPaise)));
  }
}
function render() {
  clearTimeout(hidePass);
  $("content").replaceChildren();
  document.querySelector('[data-page="family"]').hidden = !view.family;
  document.querySelector('[data-page="sponsor"]').hidden = !view.sponsor;
  for (const b of document.querySelectorAll("[data-page]"))
    b.setAttribute("aria-pressed", String(b.dataset.page === page));
  ({ trips, offers, requests, sales, family, voice, sponsor })[page](view.account.coordinator);
  clearTimeout(expiry);
  const next = [...view.trips, ...view.offers].map((t) => t.until - Date.now()).filter((t) => t > 0);
  if (next.length)
    expiry = setTimeout(
      () => {
        if (!view) return;
        if (page === "offers" || page === "trips") {
          $("content").replaceChildren(notice("A listing expired. Refresh your desk for the latest information."));
        }
      },
      Math.min(...next) + 100,
    );
}
