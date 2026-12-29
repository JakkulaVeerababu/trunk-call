// Each line and each code check is a local choice. No personal data is needed.
const byId = (id) => document.getElementById(id);
const languages = ["en", "te", "hi"];
const labels = [...document.querySelectorAll("#languages button")];
let language = Math.max(0, languages.indexOf(new URLSearchParams(location.search).get("lang")));
let scene = "start";
let replays = 0;

const pageText = {
  label: ["Connect · ఉచిత సాధన", "Connect · मुफ़्त अभ्यास"],
  lead: ["ఇంటికి", "घर तक"],
  accent: ["ఓ మాట.", "एक संदेश।"],
  intro: [
    "మీ పాత్ర, అమ్మ పాత్ర రెండూ పోషించండి. నిజంగా కాల్ చేయం, సందేశం పంపం. మైక్ అవసరం లేదు.",
    "अपनी और माँ की भूमिका निभाएँ। कोई असली कॉल या संदेश नहीं जाएगा। माइक की ज़रूरत नहीं है।",
  ],
  mode: ["నమూనా", "अभ्यास"],
  guide: ["నిజమైన కాల్‌లో", "असली कॉल पर"],
  locked: [
    "నమోదైన కుటుంబాలకే. ఇద్దరూ నమోదు చేసుకుని, సందేశం అందుకునే వ్యక్తి పంపేవారికి అనుమతి ఇవ్వాలి.",
    "केवल पंजीकृत परिवारों के लिए। दोनों का पंजीकरण और संदेश पाने वाले की अनुमति ज़रूरी है।",
  ],
  enrol: [
    "ఇద్దరూ నమ్మకమైన పరిచయాలుగా నమోదు చేసుకోవాలి. అప్పుడు ఇచ్చే ఒక్కసారి వాడే Connect కోడ్‌లను గోప్యంగా ఉంచండి.",
    "दोनों लोग भरोसेमंद संपर्क के तौर पर पंजीकरण करें। उस समय मिले एक बार इस्तेमाल होने वाले Connect कोड गुप्त रखें।",
  ],
  ask: [
    "“Open Connect” అని చెప్పి మీ కోడ్ వాడండి. ఎవరికి ఏం చెప్పాలో చెప్పండి.",
    "“Open Connect” बोलें और अपना कोड इस्तेमाल करें। बताएँ कि किसे क्या कहना है।",
  ],
  confirm: [
    "ఆపరేటర్ తిరిగి చదివే పేరు, సందేశంలోని ప్రతి మాటా సరిచూసి, అంగీకరించండి లేదా రద్దు చేయండి.",
    "ऑपरेटर से नाम और पूरा संदेश दोबारा सुनें। सब सही हो तो पुष्टि करें, वरना रद्द करें।",
  ],
  receive: [
    "అవతలి వ్యక్తి తమ కోడ్‌తో గుర్తింపు నిర్ధారించుకున్నాకే సందేశం విని జవాబు ఇవ్వవచ్చు. కాల్ ఎత్తలేకపోతే తిరిగి కాల్ చేసి కోడ్‌తో Inbox తెరవచ్చు.",
    "दूसरा व्यक्ति अपने कोड से पहचान की पुष्टि करके संदेश सुन सकता है और जवाब दे सकता है। कॉल छूट जाए तो वापस कॉल करके अपने कोड से Inbox खोल सकता है।",
  ],
  check: [
    "కొత్త కోడ్‌తో మళ్లీ Connect తెరవండి. సందేశం చేరిందో తెలుసుకోవడానికి History, జవాబు వినడానికి Inbox అడగండి.",
    "नए कोड से फिर Connect खोलें। संदेश पहुँचा या नहीं, यह जानने के लिए History और जवाब सुनने के लिए Inbox माँगें।",
  ],
};
// Keep the English guide available in the HTML even when JavaScript is disabled.
for (const [id, translations] of Object.entries(pageText)) translations.unshift(byId(id).textContent);

const roles = {
  you: ["Your phone", "మీ ఫోన్", "आपका फ़ोन"],
  mom: ["Mom’s phone", "అమ్మ ఫోన్", "माँ का फ़ोन"],
  history: ["Your history", "మీ చరిత్ర", "आपकी हिस्ट्री"],
  inbox: ["Your inbox", "మీ ఇన్‌బాక్స్", "आपका इनबॉक्स"],
};
const buttons = {
  open: ["Open Connect", "Connect తెరవండి", "Connect खोलें"],
  code: ["Use a sample code", "నమూనా కోడ్ వాడండి", "नमूना कोड इस्तेमाल करें"],
  cancel: ["Cancel", "రద్దు చేయండి", "रद्द करें"],
  send: ["Confirm message", "సందేశం నిర్ధారించండి", "संदेश की पुष्टि करें"],
  answer: ["Answer as Mom", "అమ్మగా కాల్ ఎత్తండి", "माँ बनकर कॉल उठाएँ"],
  missed: ["No answer", "కాల్ ఎత్తలేదు", "कॉल नहीं उठाया"],
  stop: ["Opt out", "కాల్స్ ఆపండి", "कॉल बंद करें"],
  wrong: ["Someone else answered", "మరొకరు ఎత్తారు", "किसी और ने उठाया"],
  inbox: ["Call back for Inbox", "Inbox కోసం తిరిగి కాల్ చేయండి", "Inbox के लिए वापस कॉल करें"],
  reply: ["Reply as Mom", "అమ్మగా జవాబు ఇవ్వండి", "माँ बनकर जवाब दें"],
  skip: ["No reply", "జవాబు వద్దు", "जवाब नहीं देना है"],
  confirm: ["Confirm reply", "జవాబు నిర్ధారించండి", "जवाब की पुष्टि करें"],
  history: ["Use a sample code & check History", "నమూనా కోడ్‌తో History చూడండి", "नमूना कोड से History देखें"],
  read: ["Open Inbox", "Inbox తెరవండి", "Inbox खोलें"],
  repeat: ["Replay reply", "జవాబు మళ్లీ చూడండి", "जवाब दोबारा देखें"],
  restart: ["Start over", "మళ్లీ మొదలుపెట్టండి", "फिर शुरू करें"],
};
const message = ["I’ll come home late.", "నేను ఇంటికి ఆలస్యంగా వస్తాను.", "मुझे घर आने में देर होगी।"];
const reply = ["I’ll keep dinner warm. Come home safely.", "భోజనం వేడిగా ఉంచుతాను. జాగ్రత్తగా రా.", "खाना गरम रखूँगी। ध्यान से आना।"];

// No transcript follows a change of handset. Each side sees only its own current line.
const scenes = {
  start: {
    role: "you",
    title: ["You’re running late.", "మీకు ఆలస్యం అవుతోంది.", "आपको देर हो रही है।"],
    words: [
      "Call Mom and tell her I’ll come home late.",
      "అమ్మకి కాల్ చేసి నేను ఇంటికి ఆలస్యంగా వస్తానని చెప్పు.",
      "माँ को फ़ोन करके बता दो कि मुझे घर आने में देर होगी।",
    ],
    hint: [
      "Try sending this message from a basic phone.",
      "సాధారణ ఫోన్‌తో ఈ సందేశం పంపడం నేర్చుకోండి.",
      "साधारण फ़ोन से यह संदेश भेजने का अभ्यास करें।",
    ],
    actions: { open: "identify" },
  },
  identify: {
    role: "you",
    title: ["Verify it’s you.", "మీ గుర్తింపు నిర్ధారించండి.", "अपनी पहचान की पुष्टि करें।"],
    hint: [
      "You and Mom are enrolled trusted contacts. Practise using your own single-use Connect code with the sample below.",
      "మీరు, అమ్మ నమ్మకమైన పరిచయాలుగా నమోదు చేసుకున్నారు. ఒక్కసారి వాడే మీ Connect కోడ్ బదులు ఇక్కడ నమూనా వాడండి.",
      "आप और माँ भरोसेमंद संपर्क के तौर पर पंजीकृत हैं। अपने एक बार इस्तेमाल होने वाले Connect कोड की जगह यहाँ नमूना चुनें।",
    ],
    actions: { code: "review", cancel: "cancelled" },
  },
  review: {
    role: "you",
    title: ["Readback for Mom", "అమ్మకు పంపే సందేశం", "माँ के लिए संदेश"],
    words: message,
    hint: [
      "The operator reads this back. Is Mom the right contact? Is every word correct?",
      "ఆపరేటర్ తిరిగి చదివిన సందేశం ఇదే. అమ్మకే పంపాలా? ప్రతి మాటా సరేనా?",
      "ऑपरेटर ने यह संदेश दोबारा पढ़ा। क्या माँ को ही भेजना है? क्या हर शब्द सही है?",
    ],
    actions: { send: "ring", cancel: "cancelled" },
  },
  cancelled: {
    role: "you",
    title: ["Cancelled before sending.", "పంపే ముందే రద్దయింది.", "भेजने से पहले रद्द हुआ।"],
    hint: [
      "Mom’s phone didn’t ring. Nothing was sent.",
      "అమ్మ ఫోన్ మోగలేదు. ఏమీ పంపలేదు.",
      "माँ का फ़ोन नहीं बजा। कुछ नहीं भेजा गया।",
    ],
    actions: { restart: "start" },
  },
  ring: {
    role: "mom",
    title: ["Incoming Connect call", "Connect కాల్ వస్తోంది", "Connect से कॉल आ रही है"],
    hint: [
      "Switch roles. Mom’s phone is ringing. The message is still private.",
      "ఇప్పుడు మీరు అమ్మ పాత్రలో ఉన్నారు. ఫోన్ మోగుతోంది. సందేశం ఇంకా గోప్యంగానే ఉంది.",
      "अब आप माँ हैं। फ़ोन बज रहा है। संदेश अभी भी गोपनीय है।",
    ],
    actions: { answer: "verify", missed: "missed" },
  },
  verify: {
    role: "mom",
    title: ["A private message awaits.", "ఒక వ్యక్తిగత సందేశం ఉంది.", "एक निजी संदेश है।"],
    hint: [
      "Mom uses her own single-use Connect code to listen. She can say “Stop Connect” to opt out.",
      "అమ్మ ఒక్కసారి వాడే తన Connect కోడ్‌తోనే సందేశం వినగలరు. కాల్స్ ఆపడానికి “కనెక్ట్ ఆపు” అనవచ్చు.",
      "माँ अपना एक बार इस्तेमाल होने वाला Connect कोड देकर संदेश सुन सकती हैं। कॉल रोकने के लिए “कनेक्ट बंद करो” कह सकती हैं।",
    ],
    actions: { code: "delivered", wrong: "private", stop: "stopped" },
  },
  private: {
    role: "mom",
    title: ["Identity unverified.", "గుర్తింపు నిర్ధారణ కాలేదు.", "पहचान की पुष्टि नहीं हुई।"],
    hint: [
      "No message was played. Mom can call back herself to check Inbox.",
      "సందేశం వినిపించలేదు. అమ్మ తిరిగి కాల్ చేసి Inbox తెరవచ్చు.",
      "संदेश नहीं सुनाया गया। माँ खुद वापस कॉल करके Inbox खोल सकती हैं।",
    ],
    actions: { inbox: "inbox", restart: "start" },
  },
  stopped: {
    role: "mom",
    title: ["Mom opted out.", "అమ్మ కాల్స్ ఆపారు.", "माँ ने कॉल बंद कर दीं।"],
    hint: [
      "No message was played. Connect calls to Mom stop here in this example.",
      "సందేశం వినిపించలేదు. ఈ ఉదాహరణలో అమ్మకు ఇక Connect కాల్స్ రావు.",
      "संदेश नहीं सुनाया गया। इस उदाहरण में माँ को अब Connect कॉल नहीं आएँगी।",
    ],
    actions: { restart: "start" },
  },
  missed: {
    role: "mom",
    title: ["No answer.", "కాల్ ఎత్తలేదు.", "कॉल नहीं उठाया।"],
    hint: [
      "The message wasn’t delivered. Mom can call back and open Inbox.",
      "సందేశం చేరలేదు. అమ్మ తిరిగి కాల్ చేసి Inbox తెరవచ్చు.",
      "संदेश नहीं पहुँचा। माँ वापस कॉल करके Inbox खोल सकती हैं।",
    ],
    actions: { inbox: "inbox", restart: "start" },
  },
  inbox: {
    role: "mom",
    title: ["Open Inbox as Mom.", "అమ్మగా Inbox తెరవండి.", "माँ बनकर Inbox खोलें।"],
    hint: [
      "Mom says “Open Connect” and uses her own single-use code before asking for Inbox.",
      "అమ్మ “Open Connect” అని చెప్పి, ఒక్కసారి వాడే తన కోడ్‌తో Inbox అడుగుతారు.",
      "माँ “Open Connect” बोलकर अपना एक बार इस्तेमाल होने वाला कोड देती हैं और Inbox माँगती हैं।",
    ],
    actions: { code: "delivered", restart: "start" },
  },
  delivered: {
    role: "mom",
    title: ["Delivered to Mom.", "అమ్మకు చేరింది.", "माँ को संदेश मिला।"],
    words: message,
    hint: [
      "Mom hears your message. Would she like to reply?",
      "అమ్మ మీ సందేశం విన్నారు. జవాబు ఇస్తారా?",
      "माँ ने आपका संदेश सुन लिया। क्या वे जवाब देना चाहेंगी?",
    ],
    actions: { reply: "reply", skip: "noReply" },
  },
  reply: {
    role: "mom",
    title: ["Check Mom’s reply.", "అమ్మ జవాబు సరిచూడండి.", "माँ का जवाब जाँचें।"],
    words: reply,
    hint: ["Return these words to the sender?", "ఈ మాటలు తిరిగి పంపాలా?", "क्या यही जवाब वापस भेजें?"],
    actions: { confirm: "history", skip: "noReply" },
  },
  history: {
    role: "you",
    title: ["Back on your phone.", "ఇప్పుడు మళ్లీ మీ ఫోన్‌లో.", "अब फिर अपने फ़ोन पर।"],
    hint: [
      "Open Connect with a fresh single-use code and ask for History to check delivery.",
      "సందేశం చేరిందో చూడటానికి కొత్త కోడ్‌తో Connect తెరిచి History అడగండి.",
      "संदेश पहुँचा या नहीं, यह देखने के लिए नए कोड से Connect खोलें और History माँगें।",
    ],
    actions: { history: "ready" },
  },
  ready: {
    role: "history",
    title: ["Delivered to Mom.", "అమ్మకు చేరింది.", "माँ को संदेश मिला।"],
    hint: [
      "Mom replied. Ask for Inbox to hear her words.",
      "అమ్మ జవాబు ఇచ్చారు. వినడానికి Inbox అడగండి.",
      "माँ का जवाब आया। सुनने के लिए Inbox माँगें।",
    ],
    actions: { read: "read" },
  },
  noReply: {
    role: "you",
    title: ["Back on your phone.", "ఇప్పుడు మళ్లీ మీ ఫోన్‌లో.", "अब फिर अपने फ़ोन पर।"],
    hint: [
      "Check History with a fresh single-use code to see whether your message reached Mom.",
      "అమ్మకు సందేశం చేరిందో చూడటానికి కొత్త కోడ్‌తో History తెరవండి.",
      "माँ को संदेश मिला या नहीं, यह देखने के लिए नए कोड से History खोलें।",
    ],
    actions: { history: "empty" },
  },
  empty: {
    role: "history",
    title: ["Delivered, no reply.", "చేరింది, జవాబు లేదు.", "संदेश मिला, जवाब नहीं।"],
    hint: [
      "Mom heard the message and chose not to reply.",
      "అమ్మ సందేశం విన్నారు. జవాబు ఇవ్వలేదు.",
      "माँ ने संदेश सुना और जवाब नहीं दिया।",
    ],
    actions: { restart: "start" },
  },
  read: {
    role: "inbox",
    title: ["Mom replied.", "అమ్మ జవాబు ఇచ్చారు.", "माँ का जवाब आया।"],
    words: reply,
    hint: [
      "Message delivered. You can replay her reply here.",
      "సందేశం చేరింది. అమ్మ జవాబు మళ్లీ ఇక్కడ చూడవచ్చు.",
      "संदेश पहुँच गया। माँ का जवाब यहाँ दोबारा देख सकते हैं।",
    ],
    actions: { repeat: "read", restart: "start" },
  },
};

const text = (lines) => lines[language];
function render(advance) {
  const step = scenes[scene];
  byId("practice").dataset.role = step.role;
  byId("role").textContent = text(roles[step.role]);
  byId("scene").textContent = text(step.title);
  byId("words").hidden = !step.words;
  byId("words").textContent = step.words ? "“" + text(step.words) + "”" : "";
  byId("hint").textContent = text(step.hint);
  if (replays) {
    byId("hint").textContent = text(["Replay", "మళ్లీ చూపించాం", "दोबारा दिखाया"]) + " · " + replays;
  }
  byId("actions").replaceChildren();
  for (const [action, next] of Object.entries(step.actions)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text(buttons[action]);
    button.onclick = () => {
      replays = action === "repeat" ? replays + 1 : 0;
      scene = next;
      render(true);
      if (replays && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        byId("words").animate([{ backgroundColor: "#bcd0ff" }, { backgroundColor: "transparent" }], 650);
      }
    };
    byId("actions").append(button);
  }
  if (advance) {
    byId("scene").focus({ preventScroll: true });
    byId("panel").scrollIntoView({ block: "nearest" });
  }
}
function translate(index) {
  language = index;
  document.documentElement.lang = languages[index] + "-IN";
  labels.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  byId("languages").setAttribute("aria-label", text(["Language", "భాష", "भाषा"]));
  for (const [id, lines] of Object.entries(pageText)) byId(id).textContent = text(lines);
  render(false);
}
labels.forEach((button, i) => {
  button.onclick = () => translate(i);
});
translate(language);
