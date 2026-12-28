import { binding, enqueue, findContact, firstOpen, inInbox, recipients, replyTo } from "./connect-engine.ts";
import {
  type ConnectStore,
  cancelNote,
  label,
  type Member,
  MINUTE,
  type Note,
  pending,
  permitted,
  readyForNotice,
  revoke,
  type State,
  type Status,
  safeText,
  validName,
} from "./connect-store.ts";
import { aliasKey, type Draft, type Lang, parseMessage, parseOptions, readback } from "./connect-voice.ts";
import { acknowledged } from "./handset.ts";
import type { PhoneReply } from "./phone.ts";
import { asciiDigits, DIGIT_WORDS } from "./spoken-digits.ts";

const utterance = (s: string) =>
  label(s)
    .replace(/[.!।]+$/gu, "")
    .trim();
const open = /^(?:open (?:trunk call )?connect|connect inbox|కనెక్ట్ తెరువు|కనెక్ట్ ఓపెన్ చేయి|कनेक्ट खोलो|कनेक्ट खोलें)$/u;
const stop = /^(?:stop connect|opt out of connect|కనెక్ట్ ఆపు|कनेक्ट बंद करो)$/u;
export const optsOut = (text: string) => stop.test(utterance(text));
const positive =
  /^(?:confirm(?: send)?|yes(?: send it)?|send now|అవును(?: పంపు| చెప్పు| అండి)?|అవునండి|పంపు|నిర్ధారించు|(?:जी )?हा[ँं](?: भेजो| जी)?|पुष्टि करो)$/u;
const next = /^(?:next|తరువాత|తర్వాత|अगला|आगे)$/u;
const reply = (say: string, end = false): PhoneReply => ({ say, status: end ? "ended" : "listening" });
const langOf = (raw: string): Lang => (raw === "te" || raw === "hi" ? raw : "en");
const choose = (lang: Lang) => (en: string, te: string, hi: string) => (lang === "te" ? te : lang === "hi" ? hi : en);
const digits = (raw: string) =>
  asciiDigits(raw)
    .split(/[\s,-]+/u)
    .map((w) => DIGIT_WORDS.get(w) ?? w)
    .join("");
type Pending =
  | { kind: "send"; d: Draft; bind: string }
  | { kind: "allow" | "block" | "alias"; id: string; nickname?: string }
  | { kind: "cancel"; group: string }
  | { kind: "reply"; id: string; text: string }
  | { kind: "quiet"; hours: [number, number] }
  | { kind: "erase" }
  | { kind: "resume" }
  | { kind: "language"; lang: Lang };
type Session = {
  phone: string;
  expires: number;
  lang: Lang;
  member?: string;
  action?: Pending;
  draft?: Draft;
  lastRequest?: string;
  view?: "history" | "inbox";
  selected?: string;
  command?: string;
};
const states: Record<Status, [string, string]> = {
  queued: ["వేచి ఉంది", "कतार में है"],
  "awaiting access": ["స్వీకర్తకు కనెక్ట్ అందుబాటులోకి వచ్చే వరకు వేచి ఉంది", "प्राप्तकर्ता की कनेक्ट सुविधा के लिए रुका है"],
  checking: ["చూస్తున్నాం", "जाँच जारी है"],
  "dialling for delivery": ["కాల్ చేస్తున్నాం", "कॉल कर रहे हैं"],
  ringing: ["కాల్ ప్రయత్నిస్తున్నాం", "कॉल का प्रयास जारी है"],
  connected: ["కనెక్ట్ అయింది, ఇంకా ధృవీకరించలేదు", "कॉल जुड़ी, पुष्टि नहीं हुई"],
  unanswered: ["ఎత్తలేదు", "जवाब नहीं मिला"],
  busy: ["లైన్ బిజీ", "व्यस्त"],
  unavailable: ["అందుబాటులో లేదు", "उपलब्ध नहीं"],
  uncertain: ["ఫలితం తెలియదు", "स्थिति अनिश्चित है"],
  received: ["అందిందని చెప్పారు", "प्राप्ति की पुष्टि हुई"],
  replied: ["జవాబు ఇచ్చారు", "जवाब आया"],
  cancelled: ["రద్దయింది", "रद्द हुआ"],
  expired: ["గడువు ముగిసింది", "समय समाप्त"],
  unverified: ["ధృవీకరించలేకపోయాం", "सत्यापन नहीं हुआ"],
  "not met": ["షరతు నెరవేరలేదు", "शर्त पूरी नहीं हुई"],
  "in inbox": ["ఇన్‌బాక్స్‌లో ఉంది", "इनबॉक्स में है"],
};
function statusText(x: Status, l: Lang) {
  const english = x === "connected" ? "connected, no acknowledgement" : x === "ringing" ? "dial requested" : x;
  return choose(l)(english, ...states[x]);
}
function shortTime(at: number, l: Lang) {
  return new Date(at).toLocaleString({ en: "en-IN", te: "te-IN", hi: "hi-IN" }[l], {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
function sayName(s: State, id: string) {
  return s.members.find((m) => m.id === id)?.name ?? "—";
}
function prepare(s: State, u: Member, a: Session, d: Draft, now: number) {
  const t = choose(a.lang);
  a.draft = d;
  if (d.condition?.kind === "train" && !/^\d{5}$/.test(d.condition.train))
    return reply(t("Say the five digit train number.", "ఐదు అంకెల రైలు నంబరు చెప్పండి.", "पाँच अंकों का ट्रेन नंबर बोलें।"));
  if (d.condition?.kind === "train" && !d.condition.station)
    return reply(
      t(
        "At which station? I can report a checked train delay, not a home arrival time.",
        "ఏ స్టేషన్? రైలు ఆలస్యం మాత్రమే చెప్పగలను.",
        "कौन सा स्टेशन? केवल जाँची हुई देरी बता सकते हैं।",
      ),
    );
  if (d.condition?.kind === "rain" && !d.condition.place)
    return reply(t("Which town should I check for rain?", "ఏ ఊరిలో వాన గురించి చూడాలి?", "किस शहर की बारिश देखूँ?"));
  delete a.draft;
  const peers = recipients(s, u, d, now);
  if (!peers)
    return reply(
      t(
        "Nothing sent. Check the contact's permission, time and message, then try again. Leave out private codes.",
        "పంపలేదు. అనుమతి, సమయం, సందేశం చూసి మళ్లీ చెప్పండి. రహస్య కోడ్లు చెప్పకండి.",
        "कुछ नहीं भेजा। अनुमति, समय और संदेश जाँचें। गुप्त कोड न बोलें।",
      ),
    );
  const start = Math.max(now + 10000, d.at);
  const latest = Math.max(...peers.map((m) => firstOpen(m, start)));
  if (latest >= d.until)
    return reply(
      t(
        "No call fits before that deadline. Choose another time.",
        "గడువుకు ముందు కాల్ చేయడం కుదరదు. మరో సమయం చెప్పండి.",
        "समय सीमा में कॉल नहीं हो सकती। दूसरा समय बोलें।",
      ),
    );
  const delay =
    latest > start
      ? t("Quiet hours may delay delivery until ", "కాల్ చేయని సమయం వల్ల ఆలస్యం కావచ్చు. ", "शांत समय से देरी हो सकती है। ") +
        shortTime(latest, a.lang) +
        ". "
      : "";
  a.action = { kind: "send", d, bind: binding(d, peers) };
  const names = peers.map((m) => m.name).join(", ");
  const access = peers.some((m) => !readyForNotice(m, firstOpen(m, start)))
    ? t(
        "Delivery may wait for private access. Only the recipient can renew it with the organiser. ",
        "స్వీకర్తకు కనెక్ట్ అందుబాటులోకి వచ్చే వరకు ఆగాల్సి రావచ్చు. వారే నిర్వాహకుడిని సంప్రదించాలి. ",
        "डिलीवरी के लिए इंतज़ार हो सकता है। केवल प्राप्तकर्ता ही आयोजक से अपनी सुविधा दोबारा चालू करवा सकते हैं। ",
      )
    : "";
  return reply(
    t("Verified contacts. ", "నమోదైన పరిచయాలు. ", "पंजीकृत संपर्क। ") + names + ". " + delay + access + readback(d, a.lang),
  );
}
function confirm(s: State, m: Member, a: Session, p: Pending, now: number) {
  switch (p.kind) {
    case "send":
      return enqueue(s, m, p.d, p.bind, now, a.lang);
    case "reply":
      return replyTo(s, m, p.id, p.text, now, a.lang);
    case "resume":
      m.muted = false;
      return true;
    case "erase":
      for (const n of s.notes) if (m.id === n.from || m.id === n.to) cancelNote(n);
      s.notes = s.notes.filter((n) => n.from !== m.id && n.to !== m.id);
      return true;
    case "language":
      m.lang = p.lang;
      a.lang = m.lang;
      return true;
    case "quiet":
      m.quiet = p.hours;
      return true;
    case "cancel": {
      const jobs = s.notes.filter((n) => n.from === m.id && n.group === p.group && pending(n));
      for (const job of jobs) cancelNote(job);
      return jobs.length > 0;
    }
    default: {
      const other = s.members.find((v) => v.family === m.family && v.id === p.id && v.id !== m.id);
      if (!other) return false;
      if (p.kind === "allow" && !m.muted) {
        if (!m.allowed.includes(p.id)) m.allowed.push(p.id);
        return true;
      }
      if (p.kind === "block") {
        m.allowed = m.allowed.filter((id) => id !== p.id);
        other.allowed = other.allowed.filter((id) => id !== m.id);
        revoke(s);
        return true;
      }
      if (p.kind === "alias" && p.nickname) {
        const key = aliasKey(p.nickname);
        if (
          !key ||
          m.aliases.some((x) => x.key === key && x.id !== p.id) ||
          s.members.some((v) => v.family === m.family && aliasKey(v.name) === key && v.id !== p.id) ||
          m.aliases.length >= 30
        )
          return false;
        m.aliases = m.aliases.filter((x) => x.key !== key);
        m.aliases.push({ id: p.id, key });
        return true;
      }
      return false;
    }
  }
}
function browse(s: State, m: Member, a: Session, view: "history" | "inbox", advance: boolean, now: number) {
  const t = choose(a.lang);
  const items = s.notes.filter((n) =>
    view === "history" ? n.from === m.id : n.to === m.id && inInbox(n, now) && permitted(s, n),
  );
  const idx = advance ? items.findIndex((n) => n.id === a.selected) + 1 : 0;
  const item = items[idx];
  a.view = view;
  a.selected = item?.id;
  if (!item)
    return reply(
      t(
        "No more messages. Say inbox, history or stop.",
        "ఇంకేమీ లేవు. ఇన్‌బాక్స్, చరిత్ర లేదా ఆపు అనండి.",
        "कोई और संदेश नहीं। इनबॉक्स, इतिहास या बंद बोलें।",
      ),
    );
  if (view === "history") {
    const update =
      item.state === "awaiting access"
        ? t(
            "Only the recipient can renew private access with the organiser. Deadline ",
            "స్వీకర్త మాత్రమే నిర్వాహకుడితో కనెక్ట్ పునరుద్ధరించగలరు. గడువు ",
            "केवल प्राप्तकर्ता ही आयोजक से अपनी सुविधा दोबारा चालू करवा सकते हैं। समय सीमा ",
          ) +
          shortTime(item.until, a.lang) +
          ". "
        : "";
    return reply(
      sayName(s, item.to) +
        ", " +
        shortTime(item.created, a.lang) +
        ". " +
        statusText(item.state, a.lang) +
        ". " +
        update +
        (pending(item)
          ? t(
              "Say receipt, next, or cancel this message to stop remaining attempts.",
              "రసీదు, తర్వాత లేదా ఈ సందేశం రద్దు అనండి.",
              "रसीद, अगला या यह संदेश रद्द करो बोलें।",
            )
          : t("Say receipt, next or stop.", "రసీదు, తర్వాత లేదా ఆపు అనండి.", "रसीद, अगला या बंद बोलें।")),
    );
  }
  item.openedAt ??= now;
  return readMessage(s, item, a.lang);
}
function readMessage(s: State, item: Note, lang: Lang) {
  const t = choose(lang);
  const person = sayName(s, item.from);
  return reply(
    t("Private message from " + person + ". ", person + " పంపిన సందేశం. ", person + " का निजी संदेश। ") +
      item.prepared +
      ". " +
      (item.parent || item.state === "replied"
        ? t("Say received or next.", "అందింది లేదా తర్వాత అనండి.", "मिल गया या अगला बोलें।")
        : t(
            "Say received, next, or reply followed by your message.",
            "అందింది, తర్వాత లేదా జవాబు అని మీ మాట చెప్పండి.",
            "मिल गया, अगला या जवाब कहकर अपना संदेश बोलें।",
          )),
  );
}

function receipt(item: Note, lang: Lang) {
  const t = choose(lang);
  const stages: [number | undefined, string][] = [
    [item.created, t("Queued", "నమోదైంది", "दर्ज हुआ")],
    [item.requestedAt, t("Dial requested", "కాల్ అభ్యర్థన", "कॉल का अनुरोध")],
    [item.connectedAt, t("Carrier confirmed connection", "లైన్ కలిసింది", "कॉल जुड़ी")],
    [item.openedAt, t("Opened in inbox", "సందేశం తెరిచారు", "इनबॉक्स में खोला")],
    [item.receivedAt, t("Acknowledged", "అందినట్లు నిర్ధారణ", "प्राप्ति की पुष्टि")],
    [item.repliedAt, t("Replied", "జవాబు ఇచ్చారు", "जवाब आया")],
  ];
  return reply(
    stages.flatMap(([time, title]) => (time === undefined ? [] : [title + " " + shortTime(time, lang)])).join(". ") +
      ". " +
      statusText(item.state, lang) +
      ".",
  );
}

function dialog(s: State, u: Member, a: Session, raw: string, now: number): PhoneReply {
  const t = choose(a.lang),
    text = utterance(raw);
  const prompt = (action: Pending, say: string) => {
    a.action = action;
    return reply(say + " " + t("Say yes to confirm.", "అవును అని నిర్ధారించండి.", "हाँ कहकर पुष्टि करें।"));
  };
  const failed = () =>
    reply(
      t(
        "No change. Check your instructions and try again.",
        "మార్పు లేదు. మళ్లీ ప్రయత్నించండి.",
        "कोई बदलाव नहीं। जाँचकर दोबारा बोलें।",
      ),
    );
  if (a.action) {
    const p = a.action;
    delete a.action;
    if (p.kind === "send") {
      const opt = parseOptions(raw);
      if (opt) return prepare(s, u, a, { ...p.d, ...opt }, now);
    }
    if (!positive.test(text) || !confirm(s, u, a, p, now)) return failed();
    if (p.kind === "send" || p.kind === "reply")
      return reply(
        t(
          "Queued. Check history for delivery. Calls respect quiet hours and credit limits.",
          "నమోదైంది. చరిత్రలో స్థితి చూడండి. అనుమతించిన సమయం, ఖర్చు పరిమితులు వర్తిస్తాయి.",
          "दर्ज हुआ। इतिहास में स्थिति देखें। शांत समय और खर्च सीमा लागू हैं।",
        ),
        true,
      );
    return reply(
      t(
        "Updated. Say another command or stop.",
        "మార్పు చేశాం. ఇంకో పని చెప్పండి లేదా ఆపు అనండి.",
        "बदलाव सहेजा। अगला काम या बंद बोलें।",
      ),
    );
  }
  if (a.draft) {
    const d = a.draft;
    delete a.draft;
    if (/^(?:no|cancel|వద్దు|रद्द|नहीं)$/u.test(text) || !d.condition) return failed();
    if (d.condition.kind === "train" && !/^\d{5}$/.test(d.condition.train)) {
      const num = digits(text);
      if (!/^\d{5}$/.test(num)) return failed();
      d.condition.train = num;
    } else {
      if (!validName(text)) return failed();
      const location = raw.trim().replace(/[.!।]+$/gu, "");
      if (d.condition.kind === "train") d.condition.station = location;
      else d.condition.place = location;
    }
    return prepare(s, u, a, d, now);
  }
  if (/^(?:inbox|my messages|ఇన్‌బాక్స్|ఇన్బాక్స్|సందేశాలు|इनबॉक्स|मेरे संदेश)$/u.test(text))
    return browse(s, u, a, "inbox", false, now);
  if (/^(?:history|message history|చరిత్ర|इतिहास)$/u.test(text)) return browse(s, u, a, "history", false, now);
  if (a.view === "history" && /^(?:receipt|details|delivery details|రసీదు|వివరాలు|रसीद|विवरण)$/u.test(text)) {
    const item = s.notes.find((n) => n.id === a.selected && n.from === u.id);
    return item ? receipt(item, a.lang) : failed();
  }
  if (a.view && next.test(text)) return browse(s, u, a, a.view, true, now);
  if (
    /^(?:cancel (?:the |my )?(?:last |this )?message|ఈ సందేశం రద్దు|సందేశం రద్దు|यह संदेश रद्द करो|संदेश रद्द करो)$/u.test(text)
  ) {
    const n =
      a.view === "history"
        ? s.notes.find((x) => x.id === a.selected && x.from === u.id && pending(x))
        : s.notes.find((x) => x.from === u.id && pending(x));
    if (!n) return failed();
    const names = s.notes
      .filter((x) => x.group === n.group && pending(x))
      .map((x) => sayName(s, x.to))
      .join(", ");
    return prompt(
      { kind: "cancel", group: n.group },
      t("Cancel all remaining attempts for ", "మిగిలిన ప్రయత్నాలు రద్దు చేయాలా? ", "बाकी प्रयास रद्द करें? ") + names + "?",
    );
  }
  if (a.view === "inbox" && a.selected) {
    const n = s.notes.find((x) => x.id === a.selected && x.to === u.id && inInbox(x, now) && permitted(s, x));
    if (n && /^(?:repeat|read again|say that again|మళ్లీ చెప్పండి|మళ్ళీ చెప్పండి|మళ్లీ చెప్పు|दोबारा सुनाओ|फिर से सुनाओ)$/u.test(text))
      return readMessage(s, n, a.lang);
    if (n && acknowledged(raw)) {
      n.receivedAt ??= now;
      if (n.state !== "replied") n.state = "received";
      return reply(
        t("Receipt confirmed.", "అందినట్లు నమోదైంది.", "पुष्टि हुई।") +
          (n.parent || n.state === "replied"
            ? t(" Say next or stop.", " తర్వాత లేదా ఆపు అనండి.", " अगला या बंद बोलें।")
            : t(" Say reply, next or stop.", " జవాబు, తర్వాత లేదా ఆపు అనండి.", " जवाब, अगला या बंद बोलें।")),
      );
    }
    if (
      n &&
      /^(?:no|nope|not received|(?:i )?(?:did not|didn't|haven't) (?:get|receive|hear|understand)(?: it| the message)?|(?:నాకు )?(?:అందలేదు|అందలేదండి|వినిపించలేదు|అర్థం కాలేదు)|(?:मुझे )?नहीं (?:मिला|मिली|सुना|समझा))$/u.test(
        text,
      )
    )
      return reply(
        t(
          "Say repeat to hear this message again, next or stop.",
          "మళ్లీ వినడానికి మళ్లీ చెప్పండి అనండి. లేదా తర్వాత, ఆపు అనండి.",
          "फिर सुनने के लिए दोबारा सुनाओ कहें। या अगला या बंद बोलें।",
        ),
      );
    const response = raw.match(/^(?:reply|జవాబు|సమాధానం|जवाब)[, ]+(.+)$/iu)?.[1]?.trim();
    if (response) {
      if (!n || n.parent || n.state === "replied" || !safeText(response)) return failed();
      const who = sayName(s, n.from);
      return prompt(
        { kind: "reply", id: n.id, text: response },
        t("Reply to ", "వీరికి జవాబు: ", "जवाब भेजें ") +
          who +
          ". " +
          response +
          ". " +
          (n.notify
            ? t("I will try to call them.", "వారికి కాల్ చేయడానికి ప్రయత్నిస్తాను.", "उन्हें कॉल करने की कोशिश होगी।")
            : t("Inbox only.", "ఇన్‌బాక్స్ మాత్రమే.", "केवल इनबॉक्स।")),
      );
    }
  }
  const allow =
    text.match(/^(?:allow |अनुमति दो |అనుమతించు )(.+)$/u) ?? text.match(/^(.+?)(?:కి అనుమతి ఇవ్వు| को अनुमति दो)$/u);
  const block = text.match(/^(?:block |ब्लॉक करो |బ్లాక్ చేయి )(.+)$/u) ?? text.match(/^(.+?)(?:ని బ్లాక్ చేయి| को ब्लॉक करो)$/u);
  const alias =
    text.match(/^remember (.+?) as (.+)$/u) ??
    text.match(/^(.+?)ని (.+?)గా గుర్తు పెట్టుకో$/u) ??
    text.match(/^(.+?) को (.+?) नाम से याद रखो$/u);
  if (allow || block || alias) {
    const name = (allow ?? block ?? alias)![1]!;
    const target = findContact(s, u, name);
    if (!target) return failed();
    if (alias) {
      const nickname = alias[2]!;
      if (!validName(nickname)) return failed();
      return prompt(
        { kind: "alias", id: target.id, nickname },
        t("Save ", "ఇలా దాచాలా? ", "सहेजें? ") + target.name + " — " + nickname + ".",
      );
    }
    return prompt(
      { kind: allow ? "allow" : "block", id: target.id },
      target.name +
        ". " +
        (allow
          ? t(
              "Let this person send you AI calls and messages?",
              "ఈ వ్యక్తి ఏఐ కాల్స్, సందేశాలు మీకు పంపవచ్చా?",
              "इस व्यक्ति से एआई कॉल और संदेश स्वीकार करें?",
            )
          : t(
              "Block their messages and remove this thread?",
              "వారి సందేశాలు ఆపి ఈ సంభాషణ తొలగించాలా?",
              "उनके संदेश रोककर यह बातचीत हटाएँ?",
            )),
    );
  }
  if (/^(?:contacts|పరిచయాలు|संपर्क)$/u.test(text)) {
    const names = s.members
      .filter((m) => m.family === u.family && m.allowed.includes(u.id) && !m.muted)
      .map((m) => m.name);
    return reply(names.join(", ") || t("Nobody has opted in yet.", "ఇంకా ఎవరూ అంగీకరించలేదు.", "अभी किसी ने अनुमति नहीं दी।"));
  }
  if (/^(?:resume connect|కనెక్ట్ మొదలు|कनेक्ट चालू)$/u.test(text))
    return prompt(
      { kind: "resume" },
      t(
        "Resume Connect? Allow each contact again.",
        "కనెక్ట్ మళ్లీ ప్రారంభించాలా? ఒక్కొక్కరికి మళ్లీ అనుమతి ఇవ్వాలి.",
        "कनेक्ट चालू करें? हर संपर्क को फिर अनुमति दें।",
      ),
    );
  if (/^(?:erase messages|సందేశాలు తొలగించు|संदेश मिटाओ)$/u.test(text))
    return prompt(
      { kind: "erase" },
      t(
        "Erase all your Connect messages on both sides and cancel pending deliveries?",
        "రెండు వైపులా ఈ సందేశాలన్నీ తొలగించి, మిగిలినవి ఆపాలా?",
        "दोनों तरफ सभी संदेश मिटाकर बाकी रोकें?",
      ),
    );
  const hours = asciiDigits(text).match(
    /^(?:quiet hours|నిశ్శబ్ద సమయం|शांत समय) (\d{1,2})(?::00)?(?: to | నుంచి | से | )(\d{1,2})(?::00)?$/u,
  );
  if (hours) {
    const x = Number(hours[1]),
      y = Number(hours[2]);
    if (x > 23 || y > 23 || x === y) return failed();
    return prompt(
      { kind: "quiet", hours: [x, y] },
      t("Quiet hours in India, 24-hour clock. ", "భారత కాలం ప్రకారం కాల్ చేయని సమయం. ", "भारतीय समय में शांत समय। ") +
        x +
        ":00 – " +
        y +
        ":00.",
    );
  }
  if (/^(?:language |భాష |भाषा )/u.test(text)) {
    const lang = (
      {
        english: "en",
        telugu: "te",
        hindi: "hi",
        తెలుగు: "te",
        హిందీ: "hi",
        ఇంగ్లీష్: "en",
        तेलुगु: "te",
        हिंदी: "hi",
        अंग्रेजी: "en",
      } as Record<string, Lang>
    )[text.split(" ").slice(1).join(" ")];
    if (!["en", "hi", "te"].includes(lang ?? "")) return failed();
    return prompt(
      { kind: "language", lang: lang! },
      t("Change your preferred language? ", "మీ భాష మార్చాలా? ", "भाषा बदलें? ") + text,
    );
  }
  const draft = parseMessage(raw, now);
  if (draft) a.lastRequest = raw;
  if (draft) return prepare(s, u, a, draft, now);
  return reply(
    t(
      "Say call Mom and tell her I will be late, inbox, history, contacts or stop.",
      "అమ్మకి కాల్ చేసి నేను ఆలస్యంగా వస్తానని చెప్పు, సందేశాలు, చరిత్ర, పరిచయాలు లేదా ఆపు అనండి.",
      "माँ को कॉल करके बताओ कि मैं देर से आऊँगा, इनबॉक्स, इतिहास, संपर्क या बंद बोलें।",
    ),
  );
}

export const isConnect = (words: string) => open.test(utterance(words)) || stop.test(utterance(words));
export const unavailable = (lang: string) =>
  reply(
    choose(langOf(lang))(
      "Private messaging is unavailable. Nothing was sent.",
      "వ్యక్తిగత సందేశాలు అందుబాటులో లేవు. ఏదీ పంపలేదు.",
      "निजी संदेश उपलब्ध नहीं हैं। कुछ नहीं भेजा गया।",
    ),
    true,
  );
export class ConnectLine {
  store: ConnectStore;
  now: () => number;
  private calls = new Map<string, Session>();
  private finished = new Map<string, number>();
  constructor(store: ConnectStore, now = Date.now) {
    this.store = store;
    this.now = now;
  }
  get size() {
    return this.calls.size;
  }
  owns(id: string) {
    return this.calls.has(id) || this.finished.has(id);
  }
  close(id: string) {
    if (!this.calls.delete(id)) return;
    if (this.finished.size >= 2048) this.finished.delete(this.finished.keys().next().value!);
    this.finished.set(id, this.now() + 15 * MINUTE);
  }
  sweep() {
    const now = this.now();
    for (const [id, v] of this.calls) if (v.expires <= now) this.close(id);
    for (const [id, t] of this.finished) if (t <= now) this.finished.delete(id);
  }
  turn(id: string, phone: string | null, words: string, language: string, allowed: boolean, initial = false) {
    try {
      const response = this.step(id, phone, words, language, allowed, initial);
      if (response.status === "ended") this.close(id);
      return response;
    } catch {
      this.close(id);
      return unavailable(language);
    }
  }
  private step(id: string, phone: string | null, raw: string, language: string, allowed: boolean, initial: boolean) {
    const now = this.now(),
      a = this.calls.get(id),
      lang = a?.lang ?? langOf(language),
      t = choose(lang),
      text = utterance(raw);
    if (this.finished.has(id))
      return reply(
        t(
          "Connect session closed. Check history in a new call.",
          "కనెక్ట్ ముగిసింది. కొత్త కాల్‌లో చరిత్ర చూడండి.",
          "कनेक्ट बंद है। नई कॉल में इतिहास देखें।",
        ),
        true,
      );
    if (
      !phone ||
      !id ||
      id.length > 180 ||
      !allowed ||
      raw.length > 600 ||
      (a && (a.phone !== phone || a.expires <= now))
    )
      return unavailable(lang);
    if (stop.test(text)) {
      this.store.change(now, (s) => {
        const owner = s.members.find((m) => m.phone === phone);
        if (!owner) return;
        owner.muted = true;
        owner.allowed = [];
        revoke(s);
      });
      for (const [key, item] of this.calls) if (item.phone === phone) this.close(key);
      return reply(
        t("Connect calls stopped for this number.", "ఈ నంబరుకు కనెక్ట్ కాల్స్ ఆపాం.", "इस नंबर की कनेक्ट कॉल बंद हैं।"),
        true,
      );
    }
    if (/^(?:stop|exit|hang up|ఆపు|పెట్టేయి|बंद|रुको)$/u.test(text))
      return reply(t("Connect closed.", "కనెక్ట్ ముగిసింది.", "कनेक्ट बंद।"), true);
    if (!a || (!a.member && (open.test(text) || a.command === raw))) {
      if (!a && !open.test(text) && !initial) return unavailable(lang);
      if (
        !a &&
        !this.store.change(now, (s) =>
          s.members.some((m) => m.phone === phone && m.codes.length > 0 && m.failures.length < 5),
        )
      ) {
        return reply(
          t(
            "Connect requires private enrolment and an unused Connect code. Ask the organiser in person. Nothing sent.",
            "కనెక్ట్ కోసం నమోదు, కొత్త కనెక్ట్ కోడ్ అవసరం. నిర్వాహకుడిని నేరుగా కలవండి. ఏదీ పంపలేదు.",
            "कनेक्ट के लिए पंजीकरण और नया कनेक्ट कोड चाहिए। आयोजक से व्यक्तिगत रूप से मिलें। कुछ नहीं भेजा।",
          ),
          true,
        );
      }
      if (!a) this.calls.set(id, { phone, expires: now + MINUTE, lang, command: initial ? raw : undefined });
      return reply(
        t(
          "In private, say only your one-use Trunk Call Connect code. Never give a bank code.",
          "ఒంటరిగా ఉన్నప్పుడు మీ ట్రంక్ కాల్ కనెక్ట్ ఒక్కసారి వాడే కోడ్ మాత్రమే చెప్పండి. బ్యాంకు కోడ్ చెప్పకండి.",
          "अकेले में केवल ट्रंक कॉल का एक बार का कनेक्ट कोड बोलें। बैंक कोड कभी न बोलें।",
        ),
      );
    }
    if (!a.member) {
      const auth = this.store.login(phone, digits(text), now);
      if (!auth)
        return reply(
          t("Access unavailable. Start a new call.", "ప్రవేశం లేదు. మళ్లీ కాల్ చేయండి.", "प्रवेश नहीं मिला। फिर से कॉल करें।"),
          true,
        );
      a.member = auth.id;
      a.lang = auth.lang;
      a.expires = now + 4 * MINUTE;
      if (!a.command)
        return reply(
          choose(a.lang)(
            "Connect is open. Say inbox, history or your request.",
            "కనెక్ట్ తెరుచుకుంది. సందేశాలు, చరిత్ర లేదా మీ పని చెప్పండి.",
            "कनेक्ट खुला है। इनबॉक्स, इतिहास या अपना काम बोलें।",
          ),
        );
      raw = a.command;
      delete a.command;
    }
    return this.store.change(now, (s) => {
      const u = s.members.find((m) => m.id === a.member && m.phone === phone);
      if (!u) return unavailable(lang);
      if (a.lastRequest === raw && (a.draft || a.action?.kind === "send")) {
        const draft = a.draft ?? (a.action?.kind === "send" ? a.action.d : undefined);
        delete a.action;
        if (draft) return prepare(s, u, a, draft, now);
      }
      return dialog(s, u, a, raw, now);
    });
  }
}
