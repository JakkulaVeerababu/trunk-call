const $ = (id) => document.getElementById(id);
const labels = {
  en: {
    keypad: "Open keypad",
    language: "Language",
    eyebrow: "Public schemes · India",
    title: "Which scheme might fit?",
    privacy: "Check the basics on this device. Keep Aadhaar numbers, bank details and one-time codes private.",
    yes: "Yes",
    no: "No",
    unsure: "Unsure",
    clear: "Reset",
    picker: "Choose a scheme",
    start: "Check each condition",
    pass: "A possible match",
    check: "Check this condition with the office",
    unknown: "There’s still a detail to confirm",
    caution: "This is a preliminary check. Only the scheme office can decide eligibility.",
    documents: "What to prepare",
    next: "Where to apply",
    apply: "Official portal ↗",
    ask: "Ask on the keypad →",
    handoff: "Only a sample question opens. Your choices stay here. Review it before starting a live call.",
    printed: "Print guide",
    checked: "Sources reviewed",
    source: "Official rules ↗",
    update: "Tenant guidance ↗",
    offline: "Saved for offline use. Links and calls need a connection.",
  },
  hi: {
    keypad: "कीपैड खोलें",
    language: "भाषा",
    eyebrow: "भारत की सरकारी योजनाएँ",
    title: "कौन सी योजना आपके लिए हो सकती है?",
    privacy: "जवाब इसी डिवाइस पर रहेंगे। आधार नंबर, बैंक की जानकारी या ओटीपी साझा न करें।",
    yes: "हाँ",
    no: "नहीं",
    unsure: "पता नहीं",
    clear: "फिर से",
    picker: "योजना चुनें",
    start: "हर शर्त जाँचें",
    pass: "ये शर्तें मिलती हैं",
    check: "यह शर्त कार्यालय से जाँचें",
    unknown: "अभी कुछ जानकारी की पुष्टि बाकी है",
    caution: "यह शुरुआती जाँच है। पात्रता पर अंतिम निर्णय संबंधित विभाग का होगा।",
    documents: "क्या तैयार रखें",
    next: "कहाँ आवेदन करें",
    apply: "सरकारी पोर्टल ↗",
    ask: "कीपैड पर पूछें →",
    handoff: "सिर्फ नमूना सवाल खुलेगा। आपके जवाब यहीं रहेंगे। कॉल से पहले सवाल देख लें।",
    printed: "प्रिंट करें",
    checked: "स्रोत की जाँच",
    source: "सरकारी नियम ↗",
    update: "बटाईदार की जानकारी ↗",
    offline: "गाइड ऑफलाइन उपलब्ध है। लिंक और कॉल के लिए कनेक्शन चाहिए।",
  },
  te: {
    keypad: "కీప్యాడ్ తెరవండి",
    language: "భాష",
    eyebrow: "భారత ప్రభుత్వ పథకాలు",
    title: "మీకు ఏ పథకం వర్తించవచ్చు?",
    privacy: "సమాధానాలు ఈ పరికరంలోనే ఉంటాయి. ఆధార్ నంబర్, బ్యాంకు వివరాలు, ఓటీపీ చెప్పకండి.",
    yes: "అవును",
    no: "కాదు",
    unsure: "తెలియదు",
    clear: "మళ్లీ",
    picker: "పథకాన్ని ఎంచుకోండి",
    start: "ఒక్కో నిబంధన చూడండి",
    pass: "ఈ నిబంధనలు సరిపోతున్నాయి",
    check: "ఈ నిబంధనను కార్యాలయంలో నిర్ధారించుకోండి",
    unknown: "మరింత సమాచారం నిర్ధారించాలి",
    caution: "ఇది ప్రాథమిక పరిశీలన మాత్రమే. తుది అర్హతను సంబంధిత కార్యాలయం నిర్ణయిస్తుంది.",
    documents: "ఏం సిద్ధం చేయాలి",
    next: "ఎక్కడ దరఖాస్తు చేయాలి",
    apply: "అధికారిక పోర్టల్ ↗",
    ask: "కీప్యాడ్‌లో అడగండి →",
    handoff: "నమూనా ప్రశ్న మాత్రమే తెరుచుకుంటుంది. మీ సమాధానాలు ఇక్కడే ఉంటాయి. కాల్ చేసే ముందు ప్రశ్న చూడండి.",
    printed: "ప్రింట్ చేయండి",
    checked: "ఆధారాల పరిశీలన",
    source: "అధికారిక నిబంధనలు ↗",
    update: "కౌలు రైతుల సమాచారం ↗",
    offline: "ఆఫ్‌లైన్‌లో గైడ్ చూడవచ్చు. లింకులు, కాల్‌లకు కనెక్షన్ అవసరం.",
  },
};
const keys = ["kisan", "bima", "ujjwala"];
const params = new URLSearchParams(location.search);
let lang = Object.hasOwn(labels, params.get("lang")) ? params.get("lang") : "en";
let current = keys.includes(params.get("scheme")) ? params.get("scheme") : "kisan";
let book,
  cached = false;
const choices = { kisan: [], bima: [], ujjwala: [] };
const plannerText = {
  en: {
    title: "Track my application",
    stage: "My progress",
    date: "My follow-up date",
    note: "Mark your own progress. Nothing is submitted or checked with an office. Only Save keeps this scheme, stage and date in this browser. Anyone using it can see them.",
    steps: ["Getting started", "Checking requirements", "Preparing documents", "Applied", "Following up", "Finished"],
    tips: [
      "Start with the checklist above.",
      "Confirm eligibility and dates with the office.",
      "Review the documents before you apply.",
      "Keep the receipt safe. Check the status with the office.",
      "Check whether the office needs anything else.",
      "You marked this task complete. Only the office can confirm approval.",
    ],
    hint: "Choose your own reminder date in India. Import the file into your calendar. It contains a generic event without the scheme name or answers.",
    calendar: "Download calendar file",
    remember: "Save on this device",
    forget: "Delete and reset",
    saved: "Saved on this device.",
    temporary: "Changes stay in this tab until you save.",
    gone: "Progress cleared for this scheme.",
    blocked: "Browser storage is unavailable. No saved data was changed.",
    overdue: "Follow-up past due.",
    today: "Follow up today.",
    event: "Check progress",
  },
  te: {
    title: "నా దరఖాస్తు పురోగతి",
    stage: "ప్రస్తుత దశ",
    date: "మళ్లీ చూసే తేదీ",
    note: "మీ పురోగతిని మీరే నమోదు చేయండి. ఇక్కడ దరఖాస్తు పంపడం లేదా కార్యాలయంతో తనిఖీ చేయడం జరగదు. భద్రపరిస్తే పథకం, దశ, తేదీ ఈ బ్రౌజర్ వాడేవారికి కనిపిస్తాయి.",
    steps: ["ప్రారంభం", "నిబంధనలు చూస్తున్నాను", "పత్రాలు సిద్ధం చేస్తున్నాను", "దరఖాస్తు చేశాను", "స్థితి చూస్తున్నాను", "పూర్తయింది"],
    tips: [
      "పైన ఉన్న ప్రశ్నలతో ప్రారంభించండి.",
      "అర్హత, తేదీలను కార్యాలయంలో నిర్ధారించుకోండి.",
      "దరఖాస్తుకు ముందు పత్రాలు సరిచూసుకోండి.",
      "రసీదును భద్రంగా ఉంచండి. కార్యాలయంలో స్థితి అడగండి.",
      "ఇంకేమైనా అవసరమా అని కార్యాలయంలో అడగండి.",
      "మీరు పని పూర్తయిందని గుర్తించారు. ఆమోదాన్ని కార్యాలయమే నిర్ధారిస్తుంది.",
    ],
    hint: "భారత కాలమానం ప్రకారం మీ తేదీ ఎంచుకోండి. ఫైల్‌ను మీ క్యాలెండర్‌లో చేర్చండి. అందులో పథకం పేరు లేదా సమాధానాలు ఉండవు.",
    calendar: "క్యాలెండర్ ఫైల్ పొందండి",
    remember: "ఈ పరికరంలో భద్రపరచండి",
    forget: "తొలగించి మళ్లీ మొదలుపెట్టండి",
    saved: "ఈ పరికరంలో భద్రపరిచాం.",
    temporary: "భద్రపరిచే వరకు మార్పులు ఈ ట్యాబ్‌లోనే ఉంటాయి.",
    gone: "ఈ పథకం పురోగతి తొలగించాం.",
    blocked: "బ్రౌజర్ నిల్వ అందుబాటులో లేదు. పాత వివరాలు మార్చలేదు.",
    overdue: "మళ్లీ చూసే తేదీ దాటింది.",
    today: "ఈ రోజే మళ్లీ చూడండి.",
    event: "పని చూడండి",
  },
  hi: {
    title: "अपने आवेदन की प्रगति देखें",
    stage: "मेरी प्रगति",
    date: "दोबारा जाँच की तारीख",
    note: "यहाँ अपनी प्रगति खुद दर्ज करें। कोई आवेदन नहीं भेजा जाता और कार्यालय से जाँच नहीं होती। सहेजने पर योजना, चरण और तारीख इस ब्राउज़र का उपयोग करने वालों को दिखेंगे।",
    steps: ["शुरुआत", "शर्तें जाँच रहा हूँ", "दस्तावेज़ जुटा रहा हूँ", "आवेदन किया", "स्थिति की जाँच", "पूरा हुआ"],
    tips: [
      "ऊपर दी गई सूची से शुरू करें।",
      "पात्रता और तारीखों की पुष्टि कार्यालय से करें।",
      "आवेदन से पहले दस्तावेज़ जाँच लें।",
      "रसीद सुरक्षित रखें। कार्यालय से स्थिति पूछें।",
      "पूछें कि क्या कार्यालय को कुछ और चाहिए।",
      "आपने काम पूरा चिह्नित किया है। मंज़ूरी की पुष्टि सिर्फ कार्यालय कर सकता है।",
    ],
    hint: "भारतीय समय के अनुसार अपनी तारीख चुनें। फ़ाइल अपने कैलेंडर में जोड़ें। इसमें योजना का नाम या जवाब नहीं होंगे।",
    calendar: "कैलेंडर फ़ाइल लें",
    remember: "इस डिवाइस पर सहेजें",
    forget: "मिटाकर फिर शुरू करें",
    saved: "इस डिवाइस पर सहेजा गया।",
    temporary: "सहेजने तक बदलाव इसी टैब में रहेंगे।",
    gone: "इस योजना की प्रगति मिटा दी गई।",
    blocked: "ब्राउज़र स्टोरेज उपलब्ध नहीं है। सहेजी गई जानकारी नहीं बदली।",
    overdue: "जाँच की तारीख बीत गई।",
    today: "आज ही जाँचें।",
    event: "काम जाँचें",
  },
};
// Keep the tracker independent of answers and drafts. Only a manual save writes to storage.
const trackerKey = (id) => "trunk-call:scheme:v1:" + id;
const indiaDay = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
function validDay(day) {
  if (typeof day !== "string" || !/^20\d\d-\d\d-\d\d$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}
function loadPlan(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(trackerKey(id)));
    if (
      saved &&
      Number.isInteger(saved.step) &&
      saved.step >= 0 &&
      saved.step <= 5 &&
      (saved.day === "" || (saved.step !== 5 && validDay(saved.day)))
    )
      return { step: saved.step, day: saved.day, status: "saved" };
  } catch {
    /* The guide also works without browser storage. */
  }
  return { step: 0, day: "", status: "temporary" };
}
const plans = Object.fromEntries(keys.map((id) => [id, loadPlan(id)]));
function trackerState() {
  const t = plannerText[lang],
    { step, day, status } = plans[current],
    today = indiaDay();
  const due = day !== "" && day <= today;
  $("tracker-state").textContent = (due ? (day === today ? t.today : t.overdue) + " " : "") + t.tips[step];
  $("tracker-state").dataset.due = String(due);
  $("follow-date").min = today;
  $("follow-date").disabled = step === 5;
  $("calendar").disabled = step === 5 || !validDay(day) || day < today;
  $("save-status").textContent = t[status];
}
function renderTracker() {
  const t = plannerText[lang],
    plan = plans[current];
  $("tracker-title").textContent = t.title + " · " + book[current].name;
  $("tracker-note").textContent = t.note;
  $("stage-label").textContent = t.stage;
  $("date-label").textContent = t.date;
  $("tracker-hint").textContent = t.hint;
  for (const id of ["calendar", "remember", "forget"]) $(id).textContent = t[id];
  $("stage").replaceChildren(...t.steps.map((step, i) => new Option(step, String(i))));
  $("stage").value = String(plan.step);
  $("follow-date").value = plan.day;
  trackerState();
}
$("stage").onchange = () => {
  const step = Number($("stage").value);
  if (step === 5) $("follow-date").value = "";
  plans[current] = { step, day: $("follow-date").value, status: "temporary" };
  trackerState();
};
$("follow-date").oninput = () => {
  plans[current].day = $("follow-date").value;
  plans[current].status = "temporary";
  trackerState();
};
$("remember").onclick = () => {
  trackerState();
  if (!$("follow-date").reportValidity()) return;
  const plan = plans[current];
  try {
    localStorage.setItem(trackerKey(current), JSON.stringify({ step: plan.step, day: plan.day }));
    plan.status = "saved";
  } catch {
    plan.status = "blocked";
  }
  trackerState();
};
$("forget").onclick = () => {
  plans[current] = { step: 0, day: "", status: "gone" };
  try {
    localStorage.removeItem(trackerKey(current));
  } catch {
    plans[current].status = "blocked";
  }
  renderTracker();
};
$("calendar").onclick = () => {
  trackerState();
  if ($("calendar").disabled || !$("follow-date").reportValidity()) return;
  const date = plans[current].day.replaceAll("-", "");
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  // Calendar clients require a UID. The generic date key contains no personal or scheme data.
  const file = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Trunk Call//Calendar//EN",
    "BEGIN:VEVENT",
    "UID:check-" + date + "@trunk-call.invalid",
    "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + date,
    "SUMMARY:" + plannerText[lang].event,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const link = document.createElement("a");
  link.download = "check-progress.ics";
  link.href = URL.createObjectURL(new Blob([file], { type: "text/calendar;charset=utf-8" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
function outcome() {
  const item = book[current][lang],
    chosen = choices[current];
  const mismatch = item.answers.findIndex((answer, i) => chosen[i] && chosen[i] !== "unsure" && answer !== chosen[i]);
  const unresolved = item.answers.findIndex((_, i) => chosen[i] === "unsure");
  const pending = item.answers.findIndex((_, i) => !chosen[i]);
  const state = mismatch >= 0 ? "check" : pending >= 0 ? "start" : unresolved >= 0 ? "unknown" : "pass";
  $("outcome").dataset.state = state;
  $("result").textContent = labels[lang][state];
  const q = mismatch >= 0 ? mismatch : state === "unknown" ? unresolved : -1;
  $("detail").textContent = (q >= 0 ? item.questions[q] + " " : "") + item.note;
}
function render() {
  const text = labels[lang],
    data = book[current],
    item = data[lang];
  document.documentElement.lang = lang;
  document.title = text.title + " · Trunk Call";
  $("language").value = lang;
  $("language").setAttribute("aria-label", text.language);
  $("picker").setAttribute("aria-label", text.picker);
  $("keypad").href = "/keypad.html?lang=" + lang;
  for (const key of [
    "keypad",
    "eyebrow",
    "title",
    "privacy",
    "clear",
    "caution",
    "documents",
    "next",
    "apply",
    "ask",
    "handoff",
    "source",
    "update",
  ])
    $(key).textContent = text[key];
  for (const key of ["intro", "docs", "where"]) $(key).textContent = item[key];
  $("name").textContent = data.name;
  $("print").textContent = text.printed;
  $("apply").href = data.apply;
  $("source").href = data.url;
  if (current === "bima") $("source").textContent = text.source.replace("↗", "(2020) ↗");
  $("resource").hidden = !data.resource;
  if (data.resource) {
    $("resource").href = data.resource.url;
    $("resource").textContent = data.resource[lang] + " ↗";
  } else $("resource").removeAttribute("href");
  $("update").hidden = !data.update;
  if (data.update) $("update").href = data.update;
  else $("update").removeAttribute("href");
  $("checked").textContent =
    text.checked +
    " · " +
    new Date(book.checked).toLocaleDateString(lang + "-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  $("offline").textContent = cached ? text.offline : "";
  // Never put checklist answers in a request, a draft or browser storage.
  $("ask").href = "/keypad.html?lang=" + lang + "#draft=" + encodeURIComponent(item.draft);
  for (const [i, button] of Array.from($("picker").children).entries()) {
    const key = keys[i];
    button.setAttribute("aria-pressed", String(key === current));
    button.lastElementChild.textContent = book[key][lang].label;
  }
  const fields = item.questions.map((q, i) => {
    const field = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = i + 1 + ". " + q;
    const row = document.createElement("div");
    row.className = "options";
    for (const option of ["yes", "no", "unsure"]) {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.autocomplete = "off";
      radio.name = "condition-" + i;
      radio.value = option;
      radio.checked = choices[current][i] === option;
      radio.onchange = () => {
        choices[current][i] = option;
        outcome();
      };
      const span = document.createElement("span");
      span.textContent = text[option];
      label.append(radio, span);
      row.append(label);
    }
    field.append(legend, row);
    return field;
  });
  $("questions").replaceChildren(...fields);
  outcome();
  renderTracker();
}
async function init() {
  const data = await fetch("/schemes.json");
  if (!data.ok) throw new Error("Scheme guide unavailable");
  book = await data.json();
  for (const id of keys) {
    const button = document.createElement("button"),
      code = document.createElement("small");
    button.type = "button";
    button.id = id;
    code.textContent = book[id].name;
    button.append(code, document.createElement("strong"));
    button.onclick = () => {
      current = id;
      render();
    };
    $("picker").append(button);
  }
  $("language").onchange = () => {
    lang = $("language").value;
    render();
  };
  $("clear").onclick = () => {
    choices[current] = [];
    render();
  };
  $("print").onclick = () => window.print();
  render();
  $("loading").hidden = true;
  $("guide").hidden = $("foot").hidden = false;
  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("/schemes.worker.js", { scope: "/schemes.html" });
      await navigator.serviceWorker.ready;
      cached = true;
      $("offline").textContent = labels[lang].offline;
    } catch {
      /* Private browsing may disable offline storage. */
    }
  }
}
init().catch(() => {
  $("loading").textContent = "Please reconnect and reload the guide. दोबारा कनेक्ट करें। మళ్లీ కనెక్ట్ అవ్వండి.";
});
