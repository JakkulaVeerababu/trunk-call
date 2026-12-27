import { readFileSync } from "node:fs";
import type { Evidence } from "../evidence.ts";
import { DIGIT_WORDS } from "../spoken-digits.ts";

type Lang = "en" | "te" | "hi";
type Key = "kisan" | "bima" | "ujjwala";
type Guide = Record<Lang, { intro: string; docs: string; where: string; note: string }> & {
  site: string;
  url: string;
  quote: string;
};
type Book = Record<Key, Guide> & { checked: string };
let saved: Book | undefined;
const load = (): Book =>
  (saved ??= JSON.parse(readFileSync(new URL("../../public/schemes.json", import.meta.url), "utf8")));

const names: Record<Key, RegExp> = {
  kisan:
    /\b(?:p[\s.]*m[\s.-]*kiss?an|kisan\s+samman\s+nidhi)\b|पी\s*एम\s*किसान|किसान\s*सम्मान\s*निधि|పీ\s*ఎం\s*కిసాన్|కిసాన్\s*సమ్మాన్\s*నిధి/iu,
  bima: /\b(?:p\s*m\s*f\s*b\s*y|fasal\s+b[iīe]+ma|crop insurance)\b|फसल\s*बीमा|पीएमएफबीवाई|పంట\s*బీమా|ఫసల్\s*బీమా|పీఎంఎఫ్‌బీవై/iu,
  ujjwala: /\b(?:p\s*m\s*u\s*y|ujj?wa?la|ujj?va?la)\b|उज्ज्वला|उज्जवला|ఉజ్వల|ఉజ్జ్వల/iu,
};
export const schemeLabels = { kisan: "PM-KISAN", bima: "PMFBY", ujjwala: "Ujjwala" } as const;

/** A reminder can retain a public scheme name, never the caller's free-form words. */
export function schemeSubject(query: string) {
  const key = (Object.keys(names) as Key[]).find((k) => names[k].test(query));
  if (!key) return;
  // A second scheme, a credit card, or any other qualifier will remain in
  // the text and fail the closed reminder templates.
  return { name: schemeLabels[key], masked: query.replace(names[key], " @ ") };
}

const prompts = {
  en: {
    ask: "I have saved guides to PM-KISAN, crop insurance and Ujjwala cooking gas. Which one would you like to check?",
    notice: "The scheme office decides eligibility.",
    private: "I cannot check individual records or submit a form. Keep identity, bank and one-time codes private.",
  },
  te: {
    ask: "నా దగ్గర పీఎం కిసాన్, పంట బీమా, ఉజ్వల గ్యాస్ పథకాల సమాచారం ఉంది. ఏది కావాలి?",
    notice: "తుది అర్హతను సంబంధిత కార్యాలయం నిర్ణయిస్తుంది.",
    private: "నేను వ్యక్తిగత రికార్డులు చూడలేను, దరఖాస్తు చేయలేను. ఆధార్, బ్యాంకు వివరాలు, ఓటీపీ చెప్పకండి.",
  },
  hi: {
    ask: "मेरे पास पीएम किसान, फसल बीमा और उज्ज्वला गैस की जानकारी है। आप किसके बारे में जानना चाहते हैं?",
    notice: "अंतिम पात्रता संबंधित विभाग तय करेगा।",
    private: "मैं निजी रिकॉर्ड नहीं देख सकती और न ही आवेदन जमा कर सकती हूँ। पहचान, बैंक की जानकारी और ओटीपी साझा न करें।",
  },
};

// Use the immediately preceding saved response only. No caller profile or session state is stored here.
function followup(words: string, previousAnswer?: string | null): Key | undefined {
  if (!previousAnswer || words.length > 96) return;
  if (
    !/^(?:(?:and |so )?(?:(?:which|what) (?:documents?|papers?|proofs?)(?: (?:are required|are needed|do I need|should I bring))?|(?:where|how) (?:can|do) I apply(?: for (?:it|this))?|am I eligible|documents?|papers?)|(?:क्या|कौन से|कौनसे) (?:कागज़|कागज|दस्तावेज़|दस्तावेज)(?: चाहिए| लगेंगे)?|(?:आवेदन )?(?:कैसे|कहाँ) (?:आवेदन )?करूँ|ఏ (?:పత్రాలు|డాక్యుమెంట్లు) (?:కావాలి|అవసరం)|(?:ఎలా|ఎక్కడ) (?:దరఖాస్తు|అప్లై) చేయాలి)[\s.?!।]*$/iu.test(
      words,
    )
  )
    return;
  const book = load();
  return (Object.keys(names) as Key[]).find((key) =>
    (["en", "hi", "te"] as const).some((language) => {
      const row = book[key][language];
      return (
        previousAnswer.includes(row.where) &&
        (previousAnswer.startsWith(row.intro) || previousAnswer.startsWith(row.docs))
      );
    }),
  );
}

/** JavaScript's \\b knows no Indian letters. */
const START = "(?<![\\p{L}\\p{M}])",
  END = "(?![\\p{L}\\p{M}])";
/** Prices, trains and hospitals are in none of the saved guides. English words also come in Indian letters. */
const OTHER_TOPIC = new RegExp(
  "\\b(?:train|price|rate|gold|hospital|temperature)s?\\b|" +
    `${START}(?:ट्रेन|रेलगाड़ी|भाव|रेट|दाम|कीमत|प्राइस|अस्पताल|हॉस्पिटल|तापमान)(?:ों|ें|ो)?${END}|` +
    `${START}(?:రైలు|రైళ్|ట్రైన్|ధర(?!ఖా|ణి)|రేట్|రేటు|ఆసుపత్రి|ఆస్పత్రి|హాస్పిటల్|ఉష్ణోగ్రత)`,
  "iu",
);
const WEATHER = new RegExp(
  "\\b(?:rain(?:s|y|ing|fall)?|weather|forecast)\\b|" +
    `${START}(?:बारिश|बरसात|वर्षा|मौसम|वेदर|रेन${END}|पानी\\s+(?:गिर|बरस))|` +
    `${START}(?:వర్ష|వాన(?!ాకాల)|వాతావరణ|వెదర్|రెయిన్)`,
  "iu",
);
/** Rain that has damaged a crop belongs to crop insurance. Rain that may come is another question. */
const AHEAD = new RegExp(
  "\\b(?:forecast|will it (?:be )?rain|is it raining|rain (?:\\w+ ){0,2}(?:tomorrow|tonight))|" +
    // Not "what will I have to do", which ends in the same word.
    `${START}(?:होगी|(?<!(?:ना|नी|कैसे)\\s+)होगा|आएगी|आएगा|गिरेगा|रहेगा|बरसेगा)${END}|పడుతుంద|పడతా`,
  "iu",
);
/** An identity, bank or phone number, also said in words, stays with the guide and never reaches a model. */
const PRIVATE = new RegExp(
  "(?:\\p{N}[\\s.,:/-]*){6}|\\b[a-z]{5}\\s?\\d{4}\\s?[a-z]\\b|\\botp\\b|ओटीपी|ఓటీపీ|" +
    `(?:${START}(?:${[...DIGIT_WORDS.keys()].join("|")})${END}[\\s.,-]*){5}`,
  "iu",
);
const JOINED = new RegExp(
  `\\b(?:and|also|plus)\\b|${START}(?:और|तथा|एवं|भी|ఇంకా|మరియు|అలాగే|కూడా|మరి)${END}|[,.?।]\\s+[\\p{L}]`,
  "iu",
);

/** These words surely hold a question that the saved guide cannot answer. */
export function asksMore(query: string): boolean {
  const words = query.normalize("NFC");
  if (PRIVATE.test(words)) return false;
  return OTHER_TOPIC.test(words) || (WEATHER.test(words) && (!names.bima.test(words) || AHEAD.test(words)));
}

/** They may hold one, on a subject that is on no list. Then it is worth a short look. */
export function mayAskMore(query: string): boolean {
  const words = query.normalize("NFC").trim();
  return !PRIVATE.test(words) && words.split(/\s+/).length >= 8 && JOINED.test(words);
}

/** Public guidance only. Never echo the question or assert a benefit, current deadline or enrolment status. */
export function schemeAnswer(words: string, language: string, previousAnswer?: string | null): Evidence | null {
  const lang = language.toLowerCase().split("-")[0];
  if (lang !== "en" && lang !== "hi" && lang !== "te") return null;
  const query = words
    .normalize("NFC")
    .replace(/[\u200c\u200d]/g, "")
    .trim();
  if (!query || /kisan\s+(?:credit|maandhan|maan dhan)|किसान\s*(?:क्रेडिट|मानधन)|కిసాన్\s*(?:క్రెడిట్|మాన్‌?ధన్)/iu.test(query))
    return null;
  const hits = (Object.keys(names) as Key[]).filter((key) => names[key].test(query));
  const key = hits[0] ?? followup(query, previousAnswer);
  const text = prompts[lang];
  if (!key || hits.length > 1) {
    if (
      !key &&
      !/\b(?:which|what|list|find|eligible for|show me)\b.{0,35}\b(?:government|govt|farm|farmer|welfare)\s+schemes?\b|सरकारी\s*योजनाएँ|ప్రభుత్వ\s*పథకాలు/iu.test(
        query,
      )
    )
      return null;
    return {
      answer: text.ask,
      site: "Trunk Call",
      url: "/schemes.html",
      quotes: [],
      checkedAt: Date.parse(load().checked),
      official: false,
      support: null,
    };
  }
  const book = load(),
    item = book[key],
    guide = item[lang];
  const personal =
    /(?:\p{N}[\s.-]*){6}|\b(?:otp|status|beneficiary|install?ment|apply for me|submit my|my payment|claim number)\b|ओटीपी|स्थिति|किस्त|स्टेटस|ఓటీపీ|స్థితి|స్టేటస్|విడత/iu.test(
      query,
    );
  // The saved guides say who can get it, with which papers and where. How much and when is looked up fresh.
  if (
    !personal &&
    /\b(?:how much|how many|amount|money|rupees|when)\b|ఎంత|ఎన్ని|ఎప్పుడు|డబ్బు|రూపాయ|कितन|कब|पैस|रुपय|रुपए/iu.test(query)
  )
    return null;
  const current = /\b(?:payment date|deadline|last date|latest|today)\b|अंतिम तारीख|ताजा|తాజా|గడువు/iu.test(query);
  const docs = /\b(?:documents?|papers?|proofs?|aadhaar|aadhar|kyc)\b|दस्तावेज|कागज|कागज़|आधार|పత్రా|ఆధార్|డాక్యుమెంట్/iu.test(
    query,
  );
  const answer = personal
    ? [text.private, guide.where]
    : [current ? guide.note : docs ? guide.docs : guide.intro, guide.where, text.notice];
  return {
    answer: answer.join(" "),
    site: item.site,
    url: item.url,
    quotes: [item.quote],
    checkedAt: Date.parse(book.checked),
    official: true,
    support: null,
  };
}
