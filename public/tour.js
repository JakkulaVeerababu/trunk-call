// No provider requests. The operator fetches new quotes after the caller reviews and submits a draft.
const $ = (id) => document.getElementById(id);
const prices = { Tomato: [2800, 3300, 2850], Onion: [2100, 2500, 2450], Potato: [1750, 1990, 2300] };
const crops = { Tomato: ["టమాటాలు", "टमाटर"], Onion: ["ఉల్లిపాయలు", "प्याज़"], Potato: ["బంగాళాదుంపలు", "आलू"] };
const routes = [
  { id: "a", name: "Madanapalle", te: "మదనపల్లె", hi: "मदनपल्ली", district: "Annamayya", trip: 600, fee: 0 },
  { id: "b", name: "Chittoor", te: "చిత్తూరు", hi: "चित्तूर", district: "Chittoor", trip: 1400, fee: 2 },
  { id: "c", name: "Tirupati", te: "తిరుపతి", hi: "तिरुपति", district: "Tirupati", trip: 1200, fee: 1.5 },
];
const input = (name, label, value, max, min = 0) =>
  "<label>" +
  label +
  '<input id="' +
  name +
  '" value="' +
  value +
  '" type="number" min="' +
  min +
  '" step="0.01" max="' +
  max +
  '" inputmode="decimal" required></label>';
// This template contains only static labels and defaults. Visitor edits are read as numbers below.
$("routes").innerHTML = routes
  .map(
    ({ id, name, trip, fee }, i) =>
      '<fieldset id="route-' +
      id +
      '"><legend>' +
      name +
      '</legend><div class="fields">' +
      input("price-" + id, "₹ / quintal", prices.Tomato[i], 10000000, 0.01) +
      input("trip-" + id, "Trip cost (₹)", trip, 10000000) +
      input("fee-" + id, "Fee (%)", fee, 100) +
      input("loss-" + id, "Spoilage (%)", 0, 100) +
      "</div></fieldset>",
  )
  .join("");
let third = false;
function toggleThird(value) {
  third = value;
  $("third").textContent = third ? "− Remove Tirupati" : "+ Compare Tirupati too";
  $("third").setAttribute("aria-expanded", String(third));
  $("route-c").disabled = $("route-c").hidden = $("market-c").hidden = !third;
  document.querySelectorAll("#receipt tr > :last-child").forEach((cell) => (cell.hidden = !third));
  $("receipt").classList.toggle("three", third);
}
const format = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (paise) => format.format(paise / 100);
const round = (n, d) => Number((n + d / 2n) / d);
const number = (key) => $(key).valueAsNumber;
const cents = (key) => Math.round(number(key) * 100);
function calculate(m, overrideLoss, overrideRate) {
  const id = m.id;
  // Same rounding order as the operator. A partial gram is rounded only once.
  const grams = BigInt(Math.round(number("kg") * 1000));
  const loss = overrideLoss ?? cents("loss-" + id),
    rate = overrideRate ?? cents("price-" + id),
    fee = cents("fee-" + id);
  const sold = round(grams * BigInt(10000 - loss), 10000n);
  const gross = round(BigInt(rate) * BigInt(sold), 100000n);
  const commission = round(BigInt(gross) * BigInt(fee), 10000n);
  const trip = cents("trip-" + id);
  return { ...m, rate, sold, gross, commission, trip, fee, loss, net: gross - commission - trip };
}
// Earliest 0.01% increment where the current leader ties or falls behind.
// Search the actual rounded proceeds so gram and paise ties agree with the receipt.
function breakEven(best, second) {
  if (best.net === second.net) return "There’s no cushion. Two or more routes already tie for the best estimate.";
  if (best.net <= 0) return "Even the highest estimate doesn't cover all the listed charges with a positive return.";
  if (calculate(best, 10000).net > second.net)
    return best.name + " stays ahead even at 100% spoilage because the other routes have higher losses.";
  let low = best.loss + 1,
    high = 10000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (calculate(best, mid).net > second.net) low = mid + 1;
    else high = mid;
  }
  return (
    "At " +
    low / 100 +
    "% total spoilage on the " +
    best.name +
    " trip, " +
    second.name +
    " would pay as much or more if its costs and losses stay the same."
  );
}
function draw(rows, best, gap) {
  const second = rows.filter((m) => m.id !== best.id).sort((x, y) => y.net - x.net)[0];
  const b = rows[1],
    rival = rows.filter((m) => m.id !== "b").sort((x, y) => y.net - x.net)[0];
  const tieFare = b.gross - b.commission - rival.net;
  $("threshold").textContent = breakEven(best, second);
  $("weather").textContent = "Ask about rain in " + best.name + " →";
  $("weather").dataset.place = best.id;
  $("ticket-weight").textContent = number("kg").toLocaleString("en-IN") + " kg";
  $("lead").textContent = gap
    ? best.name + " leads by " + money(gap)
    : third
      ? "A tie for first place"
      : "Both markets are tied";
  $("explainer").textContent =
    best.net < 0
      ? "Every route shows a loss after charges."
      : !gap
        ? rows
            .filter((m) => m.net === best.net)
            .map((m) => m.name)
            .join(" and ") + " give the same net."
        : tieFare < 0
          ? "Even a free trip to Chittoor would leave you with less than " + rival.name + "."
          : "Chittoor ties " + rival.name + " at a Chittoor trip cost of " + money(tieFare) + ".";
  if (third && gap) $("explainer").textContent = "Runner-up is " + second.name + ". " + $("explainer").textContent;
  const floor = Math.min(0, ...rows.map((m) => m.net));
  const span = Math.max(1, Math.max(...rows.map((m) => m.gross)) - floor);
  const percent = (value) => (value * 100) / span + "%";
  $("comparison").style.setProperty("--zero", percent(-floor));
  for (const { id, sold, gross, trip, commission, net } of rows) {
    $("sold-" + id).textContent = (sold / 1000).toLocaleString("en-IN");
    $("gross-" + id).textContent = money(gross);
    $("trip-total-" + id).textContent = money(trip);
    $("commission-" + id).textContent = money(commission);
    $("total-" + id).textContent = $("net-" + id).textContent = money(net);
    const bar = $("bar-" + id);
    bar.style.left = percent(Math.min(0, net) - floor);
    bar.style.width = percent(Math.abs(net));
    bar.classList.toggle("loss", net < 0);
    for (const el of ["market-", "total-"]) $(el + id).classList.toggle("winner", net === best.net);
  }
}
function promptFor(rows, lang, kind = $("question").value) {
  const crop = $("crop").value,
    kg = number("kg");
  if (kind === "annamayya")
    rows = [rows[0], { ...rows[1], name: "Mulakalacheruvu", district: "Annamayya", te: "ములకలచెరువు", hi: "मुलकलचेरुवु" }];
  if (kind === "forecast") {
    const place = routes.find((m) => m.id === $("place").value);
    if (lang === "te") return "రేపు ఆంధ్రప్రదేశ్‌లోని " + place.te + "లో వర్షం పడుతుందా?";
    if (lang === "hi") return "क्या कल आंध्र प्रदेश के " + place.hi + " में बारिश होगी?";
    return "Will it rain tomorrow in " + place.name + ", Andhra Pradesh?";
  }
  if (lang === "te")
    return (
      kg +
      " కిలోల " +
      crops[crop][0] +
      ". " +
      rows
        .map((m) => m.te + " రవాణా ₹" + m.trip / 100 + ", కమీషన్ " + m.fee / 100 + "%, నష్టం " + m.loss / 100 + "%")
        .join(". ") +
      ". ఒకే రోజు ఒకే గ్రేడ్ ధరలతో నికర ఆదాయం పోల్చండి."
    );
  if (lang === "hi")
    return (
      kg +
      " किलो " +
      crops[crop][1] +
      "। " +
      rows
        .map((m) => m.hi + " भाड़ा ₹" + m.trip / 100 + ", कमीशन " + m.fee / 100 + "%, खराबा " + m.loss / 100 + "%")
        .join("। ") +
      "। एक ही दिन और ग्रेड के भाव से शुद्ध कमाई की तुलना करें।"
    );
  const trips = rows.map(
    (m) =>
      m.name +
      ", " +
      m.district +
      ", Andhra Pradesh (₹" +
      m.trip / 100 +
      " per trip, " +
      m.fee / 100 +
      "% commission" +
      (m.loss ? ", " + m.loss / 100 + "% spoilage" : "") +
      ")",
  );
  return (
    "Compare net proceeds for " +
    kg +
    " kg of " +
    crop +
    " at " +
    trips.join(" and ") +
    ". Use comparable mandi prices."
  );
}
function summary(rows, lang) {
  const portions = rows.map((m) => {
    const amount = m.net / 100;
    if (lang === "te") return m.te + "లో " + amount + " రూపాయలు";
    if (lang === "hi") return m.hi + " में " + amount + " रुपये";
    return m.name + " " + amount + " rupees";
  });
  const start = lang === "te" ? "నమూనా నికర ఆదాయం. " : lang === "hi" ? "अनुमानित शुद्ध कमाई। " : "Sample net proceeds. ";
  return start + portions.join(", ") + ".";
}
let playing = null;
function stop() {
  if (playing) {
    playing = null;
    window.speechSynthesis.cancel();
  }
  $("speak").textContent = "Hear estimate";
  $("hear-offer").textContent = "Hear comparison";
  $("hear-line").textContent = "Hear this line";
  $("speech-note").textContent = "";
  $("audio-state").textContent = $("offer-audio").textContent = "";
}
function readAloud(button, output, status) {
  const same = playing && button.textContent === "Stop reading";
  stop();
  if (same) return;
  const synth = window.speechSynthesis;
  const lang = $("lang").value;
  const voices = synth?.getVoices().filter((v) => v.localService && v.lang.slice(0, 2) === lang) ?? [];
  if (!voices.length) {
    status.textContent =
      "No offline voice for this language on this device. Choose another language or read the estimate above.";
    return;
  }
  const line = new SpeechSynthesisUtterance(
    output.textContent.replace(
      /₹([\d,]+(?:\.\d+)?)/g,
      (_, n) => n.replaceAll(",", "") + translated(" rupees", " రూపాయలు", " रुपये"),
    ),
  );
  line.voice = voices.find((v) => v.lang.toLowerCase() === lang + "-in") ?? voices[0];
  line.lang = line.voice.lang;
  line.onend = () => {
    if (line === playing) stop();
  };
  line.onerror = () => {
    if (line === playing) {
      stop();
      status.textContent = "Couldn’t play audio. Read the estimate above.";
    }
  };
  playing = line;
  button.textContent = "Stop reading";
  synth.speak(line);
}
$("speak").onclick = () => readAloud($("speak"), $("spoken"), $("audio-state"));
$("hear-offer").onclick = () => readAloud($("hear-offer"), $("negotiation"), $("offer-audio"));
$("hear-line").onclick = () => readAloud($("hear-line"), $("speech-line"), $("speech-note"));
$("copy-line").onclick = () => copyRequest("speech-line", "speech-note");
$("speech-scene").onchange = () => {
  stop();
  renderSpeech();
};
$("rehearse").ontoggle = () => {
  if (!$("rehearse").open) stop();
};
window.addEventListener("pagehide", stop);
function render() {
  stop();
  showSaved();
  const valid = $("inputs").checkValidity();
  $("destination").hidden = $("question").value !== "forecast";
  $("alternate-note").hidden = $("question").value !== "annamayya";
  for (const id of ["receipt", "comparison", "ask", "spoken", "draft", "risk"]) $(id).hidden = !valid;
  $("speak").disabled = !valid;
  if (!valid) {
    renderOffer([]);
    $("ticket-weight").textContent = "—";
    $("lead").textContent = "Check the inputs";
    $("explainer").textContent =
      "Enter a positive load and price, a non-negative trip cost, and percentages from 0 to 100.";
    $("ask").removeAttribute("href");
    return;
  }
  const rows = routes.slice(0, third ? 3 : 2).map((m) => calculate(m));
  const sorted = rows.slice().sort((x, y) => y.net - x.net);
  draw(rows, sorted[0], sorted[0].net - sorted[1].net);
  renderOffer(sorted, rows);
  const lang = $("lang").value;
  const draft = promptFor(rows, lang);
  $("draft").lang = $("spoken").lang = lang;
  $("draft").textContent = draft;
  $("spoken").textContent = summary(sorted, lang);
  $("ask").href = "/keypad.html?lang=" + lang + "#draft=" + encodeURIComponent(draft);
}
$("inputs").oninput = (e) => {
  if (e.target === $("kg") || e.target === $("crop")) $("agreed").checked = false;
  if (e.target === $("crop")) {
    routes.forEach(({ id }, i) => ($("price-" + id).value = prices[$("crop").value][i]));
    $("produce").textContent = $("crop").selectedOptions[0].textContent.toLowerCase() + "?";
  }
  render();
};
$("inputs").onsubmit = (e) => e.preventDefault();
$("inputs").onreset = () =>
  requestAnimationFrame(() => {
    for (const id of ["terms", "preview", "sale"]) $(id).reset();
    resetPractice();
    clearSale();
    toggleThird(false);
    $("produce").textContent = "tomatoes?";
    $("question").value = "prices";
    render();
  });
$("third").onclick = () => {
  toggleThird(!third);
  render();
};
$("change").onclick = () => {
  $("trip-b").value = "3000";
  render();
};
$("rain").onclick = () => {
  $("loss-b").value = "10";
  render();
};
$("weather").onclick = () => {
  $("question").value = "forecast";
  $("place").value = $("weather").dataset.place;
  render();
  $("ask").focus();
};
for (const id of ["lang", "question", "place"]) $(id).onchange = render;
$("offer-lang").onchange = () => {
  $("lang").value = $("offer-lang").value;
  render();
};

// The farm buyer accepts the entire load at one price. All charges are in paise.
const valueOfLoad = (g, price) => round(BigInt(g) * BigInt(price), 1000n);
const translated = (en, te, hi) => ($("lang").value === "te" ? te : $("lang").value === "hi" ? hi : en);
let offer = null,
  practice = null,
  sale = null;
function offerText({ best, delta, target, net }) {
  const difference = money(Math.abs(delta));
  const en =
    delta === 0
      ? "Both options tie."
      : delta > 0
        ? best.name + " leads by " + difference + "."
        : "Pickup leads by " + difference + ".";
  const te = delta === 0 ? "రెండింటికీ సమానమే." : (delta > 0 ? best.te + "లో" : "పికప్‌లో") + " " + difference + " ఎక్కువ.";
  const hi = delta === 0 ? "दोनों बराबर हैं।" : (delta > 0 ? best.hi : "पिकअप") + " में " + difference + " ज़्यादा मिलेंगे।";
  if (delta <= 0)
    return translated(
      "Pickup leaves " +
        money(net) +
        ". " +
        en +
        (best.net < 0 ? " Even the best trip loses " + money(-best.net) + "." : "") +
        " Keep the existing offer or ask for more.",
      "పికప్‌లో నికరంగా " +
        money(net) +
        " వస్తుంది. " +
        te +
        (best.net < 0 ? " ఉత్తమ మార్కెట్‌కు వెళ్లినా నష్టం " + money(-best.net) + "." : "") +
        " ప్రస్తుత ధర తగ్గించాల్సిన అవసరం లేదు.",
      "पिकअप पर शुद्ध रकम " +
        money(net) +
        " है। " +
        hi +
        (best.net < 0 ? " सबसे अच्छी मंडी जाने पर भी नुकसान " + money(-best.net) + " है।" : "") +
        " मौजूदा भाव घटाने की ज़रूरत नहीं है।",
    );
  if (target > 100_000_000)
    return translated(
      "The matching rate exceeds the supported range. Check the buyer’s deductions and load.",
      "సరిపోలే ధర పరిమితి దాటింది. కోతలు, బరువు సరిచూడండి.",
      "बराबरी का भाव सीमा से बाहर है। कटौती और वज़न जाँचें।",
    );
  return translated(
    "Pickup leaves " +
      money(net) +
      ". " +
      en +
      " At " +
      money(target) +
      " per kg or more, pickup matches or beats the best market estimate.",
    "పికప్‌లో నికరంగా " +
      money(net) +
      " వస్తుంది. " +
      te +
      " కిలోకు కనీసం " +
      money(target) +
      " ఇస్తే పికప్‌లో ఉత్తమ మార్కెట్ అంచనాకు సమానంగా లేదా ఎక్కువ వస్తుంది.",
    "पिकअप पर शुद्ध रकम " +
      money(net) +
      " है। " +
      hi +
      " कम से कम " +
      money(target) +
      " प्रति किलो पर पिकअप में सबसे अच्छे मंडी अनुमान के बराबर या ज़्यादा मिलेगा।",
  );
}
function renderOffer(sorted, rows) {
  $("offer-lang").value = $("lang").value;
  const valid = sorted.length && $("terms").checkValidity();
  const g = valid ? Math.round(number("kg") * 1000) : 0;
  const price = cents("rate"),
    cuts = cents("cuts");
  const net = valid ? valueOfLoad(g, price) - cuts : 0;
  const ready = valid && net >= 0 && $("agreed").checked;
  const kg = number("kg"),
    crop = $("crop");
  $("check-terms").lang = valid ? $("lang").value : "en";
  $("check-terms").textContent = valid
    ? translated(
        "The buyer accepts all " +
          kg +
          " kg of " +
          crop.selectedOptions[0].textContent.toLowerCase() +
          " at " +
          money(price) +
          "/kg and deducts " +
          money(cuts) +
          " in total.",
        "వ్యాపారి మొత్తం " +
          kg +
          " కిలోల " +
          crops[crop.value][0] +
          " కిలోకు " +
          money(price) +
          " చొప్పున తీసుకుంటారు. మొత్తం కోతలు " +
          money(cuts) +
          ".",
        "खरीदार पूरे " +
          kg +
          " किलो " +
          crops[crop.value][1] +
          " के लिए " +
          money(price) +
          " प्रति किलो देगा। कुल कटौती " +
          money(cuts) +
          " है।",
      )
    : "Confirm the load and all pickup charges.";
  $("agreed").disabled = !valid || net < 0;
  $("quote-note").textContent = !valid
    ? "Check the load, market prices, offer and deductions."
    : net < 0
      ? "Deductions exceed the value of the load. Check the offer."
      : !ready
        ? "Check the buyer’s terms to see a suggested asking price."
        : "";
  $("offer-result").hidden = $("offer-options").hidden = !ready;
  $("copy-status").textContent = "";
  const key = ready ? JSON.stringify([$("crop").value, g, price, cuts, sorted]) : null;
  if (key !== offer?.key) {
    resetPractice();
    clearSale();
  }
  offer = null;
  if (!ready) {
    $("speech-line").textContent = "";
    $("ask-offer").removeAttribute("href");
    return;
  }
  const best = sorted[0];
  $("watched-market").textContent = best.name;
  // Gross rounds to the nearest paisa. Solve round(grams * rate / 1000) >= required.
  const target =
    best.net + cuts <= 0 ? 0 : Number((BigInt(best.net + cuts) * 1000n - 500n + BigInt(g) - 1n) / BigInt(g));
  offer = { key, best, sorted, net, target, delta: best.net - net };
  $("pickup-net").textContent = money(net);
  $("mandi-net").textContent = money(best.net);
  $("match-rate").textContent = target > 100_000_000 ? "Check terms" : money(Math.max(price, target));
  $("negotiation").textContent = offerText(offer);
  renderSpeech();
  $("accepted").max = String(g / 1000);
  $("sold-to").lastElementChild.hidden = $("sold-to").lastElementChild.disabled = !third;
  if (!third && $("sold-to").value === "c") $("sold-to").value = "pickup";
  for (const id of ["negotiation", "preview-result", "follow-up", "sale-result", "last-sale"])
    $(id).lang = $("lang").value;
  const rate = "₹" + price / 100,
    total = "₹" + cuts / 100;
  $("follow-up").textContent = translated(
    "Compare pickup at " + rate + " per kg with " + total + " deductions.",
    "పికప్ ధర కిలోకు " + rate + ", మొత్తం కోతలు " + total + ". పోల్చండి.",
    "पिकअप भाव " + rate + " प्रति किलो, कुल कटौती " + total + "। तुलना करें।",
  );
  const draft = promptFor(rows, $("lang").value, "prices");
  $("ask-offer").href = "/keypad.html?lang=" + $("lang").value + "#draft=" + encodeURIComponent(draft);
  if (practice?.at) showPractice();
  if (sale) $("sale-result").textContent = saleText(sale);
}
$("terms").onsubmit = (e) => e.preventDefault();
$("terms").oninput = (e) => {
  if (e.target !== $("agreed")) $("agreed").checked = false;
  render();
};
async function copyRequest(source, status) {
  const text = $(source).textContent;
  try {
    await navigator.clipboard.writeText(text);
    if (text === $(source).textContent) $(status).textContent = "Copied. Review before sending.";
  } catch {
    $(status).textContent = "Select and copy the request above.";
  }
}
$("copy-offer").onclick = () => copyRequest("follow-up", "copy-status");
$("copy-watch").onclick = () => copyRequest("watch-words", "watch-status");
function renderSpeech() {
  if (!offer) return;
  const { best, sorted, net, target } = offer;
  const kg = number("kg"),
    cuts = money(cents("cuts")),
    crop = $("crop").value;
  const bid = money(Math.max(cents("rate"), target));
  const scene = $("speech-scene").value;
  const voice = $("speech-line");
  voice.lang = $("lang").value;
  if (scene === "buyer")
    voice.textContent =
      target > 100_000_000
        ? offerText(offer)
        : translated(
            "Can you collect all " +
              kg +
              " kg of " +
              crop.toLowerCase() +
              " at " +
              bid +
              " per kg with total deductions of " +
              cuts +
              "? When will you pay?",
            "మొత్తం " +
              kg +
              " కిలోల " +
              crops[crop][0] +
              " కిలోకు " +
              bid +
              " చొప్పున తీసుకుంటారా? మొత్తం కోతలు " +
              cuts +
              " కదా? డబ్బు ఎప్పుడు ఇస్తారు?",
            "पूरे " +
              kg +
              " किलो " +
              crops[crop][1] +
              " क्या आप " +
              bid +
              " प्रति किलो में उठा लेंगे? कुल कटौती " +
              cuts +
              " ही होगी? भुगतान कब होगा?",
          );
  if (scene === "driver") {
    // Only propose a fare up to the current trip cost, preserving the requested gain.
    const valid = $("minimum").checkValidity(),
      limit = best.net + best.trip - net - cents("minimum");
    const fare = money(Math.max(0, Math.min(best.trip, limit)));
    voice.textContent = !valid
      ? translated("Check the extra amount in the practice watch.", "అదనపు మొత్తం సరిచూడండి.", "अतिरिक्त रकम जाँचें।")
      : limit < 0
        ? translated(
            "Even free transport misses the " + money(cents("minimum")) + " target. Check market prices again.",
            "ఉచిత రవాణాతో కూడా లక్ష్యం చేరదు. మార్కెట్ ధరలు మళ్లీ అడగండి.",
            "मुफ़्त ढुलाई से भी लक्ष्य नहीं मिलेगा। मंडी भाव फिर पूछें।",
          )
        : translated(
            "Can you take all " + kg + " kg to " + best.name + " for " + fare + " total, including loading and tolls?",
            "మొత్తం " + kg + " కిలోలు " + best.te + "కు లోడింగ్, టోల్ కలిపి " + fare + "కి తీసుకెళ్తారా?",
            "क्या आप पूरे " + kg + " किलो " + best.hi + " तक लदाई और टोल समेत कुल " + fare + " में ले जाएँगे?",
          );
  }
  if (scene === "no-buyer") {
    const edge = money(best.net - sorted[1].net);
    voice.textContent =
      best.net <= 0
        ? translated(
            "No trip leaves a positive net. Get a new price or fare first.",
            "ఏ ప్రయాణంలోనూ డబ్బు మిగలదు. కొత్త ధర లేదా కిరాయి కనుక్కోండి.",
            "किसी भी सफ़र में रकम नहीं बचेगी। नया भाव या किराया पूछें।",
          )
        : best.net === sorted[1].net
          ? translated(
              "The best two markets tie at " + money(best.net) + ". Recheck before leaving.",
              "మొదటి రెండు మార్కెట్లలో సమానం " + money(best.net) + ". ధరలు సరిచూడండి.",
              "दोनों प्रमुख मंडियों में बराबर " + money(best.net) + " मिलेंगे। भाव फिर जाँचें।",
            )
          : translated(
              best.name +
                " leaves " +
                money(best.net) +
                ", " +
                edge +
                " more than " +
                sorted[1].name +
                ". Confirm transport and grade before leaving.",
              best.te +
                "లో " +
                money(best.net) +
                " మిగులుతుంది. " +
                sorted[1].te +
                " కంటే " +
                edge +
                " ఎక్కువ. రవాణా, గ్రేడ్ నిర్ధారించండి.",
              best.hi +
                " में " +
                money(best.net) +
                " बचेंगे। " +
                sorted[1].hi +
                " से " +
                edge +
                " ज़्यादा। ढुलाई और ग्रेड पक्का करें।",
            );
  }
  if (scene === "no-truck")
    voice.textContent = translated(
      "Farm pickup leaves " + money(net) + ". Confirm the buyer can collect before deciding.",
      "పికప్‌లో " + money(net) + " మిగులుతుంది. వ్యాపారి వచ్చి తీసుకుంటారో అడగండి.",
      "पिकअप से " + money(net) + " बचेंगे। पहले पूछें कि खरीदार खेत से ले जाएगा या नहीं।",
    );
  if (scene === "both")
    voice.textContent = translated(
      "Neither option is confirmed. Get a new offer or fare first.",
      "రెండూ కుదరలేదు. కొత్త పికప్ ధర లేదా కిరాయి అడగండి.",
      "दोनों विकल्प उपलब्ध नहीं हैं। नया भाव या किराया पूछें।",
    );
}
// Each practice run is a two-step calculation on the page. No schedule or simulated
// quote can reach the live draft. Edits to the original assumptions reset the run.
function resetPractice() {
  practice = null;
  $("watch-draft").hidden = true;
  $("preview-result").hidden = $("next-quote").hidden = $("later-rate").disabled = $("arrives").disabled = true;
  $("start-preview").hidden = false;
}
function showPractice() {
  const { best } = offer;
  const { at, delta, expired, minimum, deadline } = practice;
  const extra = money(Math.abs(delta)),
    threshold = money(minimum);
  const matched = delta >= minimum;
  const en = expired
    ? "Deadline passed. This quote would not trigger a call."
    : matched
      ? "This meets the " + threshold + " minimum and would trigger a call."
      : "Waiting for a gain of " + threshold + " before " + deadline + ".";
  const te = expired
    ? "గడువు ముగిసింది. ఈ ధరకు కాల్ రాదు."
    : matched
      ? "లాభం కనీసం " + threshold + ". కాల్ వస్తుంది."
      : deadline + " లోపు " + threshold + " అదనంగా రావడం కోసం వేచి ఉంది.";
  const hi = expired
    ? "समय निकल गया। इस भाव पर कॉल नहीं आएगी।"
    : matched
      ? "अंतर कम से कम " + threshold + " है। कॉल आएगी।"
      : deadline + " से पहले " + threshold + " के अंतर का इंतज़ार है।";
  $("preview-result").hidden = false;
  $("preview-result").textContent =
    at +
    " IST · " +
    translated(
      "Practice. " +
        (expired
          ? ""
          : delta === 0
            ? "Both options tie. "
            : best.name + " pays " + extra + (delta < 0 ? " less" : " more") + " than pickup. ") +
        en,
      "నమూనా. " + (expired ? "" : best.te + "లో పికప్ కంటే " + extra + (delta < 0 ? " తక్కువ. " : " ఎక్కువ. ")) + te,
      "अभ्यास। " + (expired ? "" : best.hi + " में पिकअप से " + extra + (delta < 0 ? " कम। " : " ज़्यादा। ")) + hi,
    );
  // Native shortcut templates currently support whole morning hours.
  const [hour, minute] = deadline.split(":").map(Number);
  const time = (hour % 12 || 12) + (minute ? ":" + deadline.slice(3) : "") + (hour < 12 ? " AM" : " PM");
  const amount = "₹" + minimum / 100;
  const english = "Call me tomorrow before " + time + " if " + best.name + " beats pickup by at least " + amount + ".";
  const nativeTime = hour < 12 && !minute;
  $("watch-words").lang = nativeTime ? $("lang").value : "en";
  const finalMinutes = hour * 60 + minute - 15;
  $("final-check").textContent =
    String(Math.floor(finalMinutes / 60)).padStart(2, "0") + ":" + String(finalMinutes % 60).padStart(2, "0") + " IST";
  const suffix = $("either-way").checked
    ? nativeTime
      ? translated(" Call me either way.", " లేకపోయినా చెప్పండి.", " नहीं हुआ तो भी बताइए।")
      : " Call me either way."
    : "";
  $("watch-words").textContent =
    (nativeTime
      ? translated(
          english,
          "రేపు ఉదయం " + hour + " గంటల ముందు పికప్ కంటే " + best.te + "లో కనీసం " + amount + " ఎక్కువ వస్తే కాల్ చేయండి.",
          "कल सुबह " + hour + " बजे से पहले पिकअप से " + best.hi + " में कम से कम " + amount + " ज़्यादा मिले तो कॉल करें।",
        )
      : english) + suffix;
  $("watch-status").textContent = "";
  $("watch-draft").hidden = false;
}
$("either-way").onchange = () => {
  if (practice?.at) showPractice();
};
$("preview").oninput = (e) => {
  if (e.target === $("minimum")) {
    stop();
    renderSpeech();
  }
  if (e.target === $("before") || e.target === $("minimum")) resetPractice();
  else if (practice) {
    practice.at = "";
    $("preview-result").hidden = $("watch-draft").hidden = true;
  }
};
$("preview").onsubmit = (e) => {
  e.preventDefault();
  if (!offer) return;
  const { best, net } = offer;
  const later = !$("next-quote").hidden;
  const at = later ? $("arrives").value : "08:00";
  const minimum = cents("minimum"),
    deadline = $("before").value;
  const expired = at >= deadline;
  const delta = expired ? null : later ? calculate(best, undefined, cents("later-rate")).net - net : offer.delta;
  if (!later && delta < minimum) {
    $("rate-label").textContent = best.name + " (₹ / quintal)";
    $("later-rate").value = String(Math.min(10000000, (best.rate + 10000) / 100));
    $("next-quote").hidden = $("later-rate").disabled = $("arrives").disabled = false;
    $("start-preview").hidden = true;
    $("later-rate").focus();
  }
  practice = { at, minimum, deadline, delta, expired };
  showPractice();
};

// Only a fixed set of amounts and the channel ever leave the page, via an explicit
// download or opt-in storage. Discard any malformed or unexpected stored data.
const savedKey = "trunk-call:last-sale:v1";
function clearSale() {
  sale = null;
  $("sale-result").hidden = $("export-sale").hidden = true;
  $("sale-status").textContent = "";
  $("private-copy").checked = false;
}
function savedSale() {
  try {
    const record = JSON.parse(localStorage.getItem(savedKey));
    if (
      record &&
      ["pickup", "mandi"].includes(record.channel) &&
      [record.estimate, record.paid].every((n) => Number.isSafeInteger(n) && Math.abs(n) <= 100000000000000)
    )
      return { channel: record.channel, estimate: record.estimate, paid: record.paid };
  } catch {
    /* Storage may be unavailable. In-memory comparison still works. */
  }
  return null;
}
function saleText({ channel, estimate, paid }) {
  const diff = paid - estimate,
    pickup = channel === "pickup";
  const difference = (diff > 0 ? "+" : "") + money(diff);
  return translated(
    (pickup ? "Pickup" : "Mandi") +
      " · Estimated " +
      money(estimate) +
      " · Reported net " +
      money(paid) +
      " · Difference " +
      difference,
    (pickup ? "పికప్" : "మార్కెట్") +
      " · అంచనా " +
      money(estimate) +
      " · తెలిపిన నికర ఆదాయం " +
      money(paid) +
      " · తేడా " +
      difference,
    (pickup ? "पिकअप" : "मंडी") +
      " · अनुमान " +
      money(estimate) +
      " · बताई गई शुद्ध कमाई " +
      money(paid) +
      " · अंतर " +
      difference,
  );
}
function showSaved() {
  const saved = savedSale();
  $("saved-sale").hidden = !saved;
  $("last-sale").textContent = saved ? saleText(saved) : "";
  $("last-sale").lang = $("lang").value;
}
$("sale").oninput = (e) => {
  if (e.target !== $("private-copy")) clearSale();
};
$("sale").onsubmit = (e) => {
  e.preventDefault();
  if (!offer) return;
  const route = $("sold-to").value;
  const pickup = route === "pickup";
  const estimate = pickup ? offer.net : offer.sorted.find((m) => m.id === route).net;
  const paid = valueOfLoad(Math.round(number("accepted") * 1000), cents("actual")) - cents("charges");
  sale = { channel: pickup ? "pickup" : "mandi", estimate, paid };
  $("sale-result").textContent = saleText(sale);
  $("sale-result").hidden = $("export-sale").hidden = false;
  $("sale-status").textContent = "";
  if ($("private-copy").checked) {
    try {
      localStorage.setItem(savedKey, JSON.stringify(sale));
      showSaved();
      $("sale-status").textContent = "Saved on this browser.";
    } catch {
      $("sale-status").textContent = "This browser blocked saving. Download a copy to keep the result.";
    }
    $("private-copy").checked = false;
  }
};
$("clear-sale").onclick = () => {
  try {
    localStorage.removeItem(savedKey);
    showSaved();
    $("sale").reset();
    clearSale();
    $("sale-status").textContent = "Saved result deleted.";
  } catch {
    $("sale-status").textContent = "This browser blocked deletion. Check your storage settings.";
  }
};
window.addEventListener("storage", (e) => {
  if (e.key === savedKey || e.key === null) showSaved();
});
function download(record) {
  if (!record) return;
  const { channel, estimate, paid } = record;
  const csv =
    "channel,estimated_inr,self_reported_net_inr,difference_inr\r\n" +
    channel +
    "," +
    [estimate, paid, paid - estimate].map((n) => (n / 100).toFixed(2)).join(",") +
    "\r\n";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "trunk-call-sale.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
$("export-sale").onclick = () => download(sale);
$("export-saved").onclick = () => download(savedSale());
toggleThird(false);
render();
function openPickup() {
  if (location.hash === "#pickup") {
    $("pickup").open = true;
    $("pickup").scrollIntoView();
  }
}
window.addEventListener("hashchange", openPickup);
openPickup();
