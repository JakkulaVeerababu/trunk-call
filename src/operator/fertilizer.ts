import type { Evidence } from "../evidence.ts";

// Only public guidance. The release describes the national process. It cannot
// establish whether a particular district, shop, or farmer is covered.
export const fertilizerNotice = "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2353304&lang=2&reg=3";
type Lang = "en" | "te" | "hi";
const guide = {
  en: "The central government’s December 2026 guidance says that where FFS is available, you can sign in to the app, check stock, choose a retailer and book fertilizer. Look for a confirmation by SMS. Ask your local agriculture office which rules apply in your village or for help without a smartphone.",
  te: "కేంద్రం డిసెంబరు 2026లో తెలిపిన ప్రకారం, మీ ప్రాంతంలో ఎఫ్ ఎఫ్ ఎస్ ఉంటే ఆ యాప్‌లో లాగిన్ అయి, ఎరువుల నిల్వ చూసి, దుకాణం ఎంచుకుని బుక్ చేయండి. బుకింగ్ ఖాయమైతే మెసేజ్ వస్తుంది. మీ ఊరి నిబంధనల కోసం లేదా స్మార్ట్‌ఫోన్ లేకపోతే స్థానిక వ్యవసాయ అధికారిని అడగండి.",
  hi: "दिसंबर 2026 में केंद्र सरकार ने बताया कि जहाँ एफ एफ एस उपलब्ध है, वहाँ ऐप में लॉग इन करके खाद का स्टॉक देखें, दुकान चुनें और बुक करें। बुकिंग पक्की होने पर मैसेज आएगा। अपने गाँव के नियम या बिना स्मार्टफोन के मदद के लिए स्थानीय कृषि अधिकारी से पूछें।",
};
const unavailable = {
  en: "I couldn't verify the fertilizer booking instructions. Please check with your local agriculture office. I haven't made a booking.",
  te: "ఎరువుల బుకింగ్ వివరాలు నిర్ధారించలేకపోయాను. స్థానిక వ్యవసాయ అధికారిని అడగండి. నేను బుకింగ్ చేయలేదు.",
  hi: "मैं खाद बुक करने के नियम जाँच नहीं सकी। स्थानीय कृषि अधिकारी से पूछें। मैंने बुकिंग नहीं की है।",
};

export function asksFertilizerRules(raw: string): boolean {
  const s = raw
    .normalize("NFC")
    .replace(/[\u200c\u200d]/gu, "")
    .toLowerCase()
    .trim();
  if (s.length > 360 || !/\b(?:urea|fertili[sz]ers?)\b|యూరియా|యురియా|ఎరువు|ఎరువుల|ఎరువులు|यूरिया|उर्वरक|खाद/u.test(s))
    return false;
  // A follow-up action, local stock, price or dose needs its own source or consent.
  if (
    /\b(?:call|ring|remind|alert|cancel|book (?:it|for|my|me)|dose|apply|spray|rate|cost|price|stock|quantity|quota|subsidy|weather|train|who|where|nearest|when|skin|cream|test)\b|కాల్|ఫోన్|గుర్తు|ధర|రేటు|మోతాదు|స్టాక్|ఎంత|ఎక్కడ|ఎప్పుడు|సబ్సిడీ|వర్షం|రైలు|క్రీమ్|బుక్ చేయి|బుక్ చెయ్యి|फोन|कॉल|कीमत|भाव|दाम|कितन|मात्रा|स्टॉक|कहाँ|बारिश|ट्रेन|बुक कर दो|[0-9०-९౦-౯]{5}/u.test(
      s,
    )
  )
    return false;
  const buying =
    /\b(?:buy|buying|purchase|purchasing|booking|book)\b|కొనాల|కొనుగో|కొనడం|తీసుకోవాల|బుకింగ్|బుక్ చేయాల|खरीद|बुकिंग|बुक कर/u.test(s);
  return (
    buying &&
    /\b(?:how|rules?|steps?|process|procedure|what do i need)\b|రూల్|నిబంధన|నియమ|ఎలా|ఏం చేయా|ఏమి చేయా|क्या कर|कैसे|नियम|प्रक्रिया/u.test(
      s,
    )
  );
}

type Notice = { quotes: string[]; checkedAt: number };
let recent: Notice | undefined;
async function readNotice(signal: AbortSignal, get: typeof fetch): Promise<Notice | null> {
  const response = await get(fertilizerNotice, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("text/html")) return null;
  const reader = response.body.getReader();
  let html = "";
  const decoder = new TextDecoder();
  try {
    // The site's own hidden form metadata can exceed 600 KiB. Skip the
    // appendix, and cap the bytes even if a future page omits the paragraph.
    let bytes = 0;
    while (bytes < 1024 * 1024) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024 * 1024) return null;
      html += decoder.decode(value, { stream: true });
      if (html.includes("SMS confirmation") && html.includes("selected retailer.")) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const text = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|\s+/g, " ")
    .replace(/\s+/g, " ");
  const start = text.indexOf("Framework for Fertilizer Sale (FFS)");
  if (start < 0 || !text.includes("Department of Fertilizers") || !text.includes("22 DEC 2026")) return null;
  const section = text.slice(start, start + 1200);
  if (
    !/log in.{0,280}check fertilizer stock availability.{0,90}pre-book.{0,110}retailer.{0,160}SMS confirmation/i.test(
      section,
    )
  )
    return null;
  const snippets = ["check fertilizer stock availability", "pre-book the required fertilizers", "SMS confirmation"];
  if (!snippets.every((s) => section.includes(s))) return null;
  return { quotes: snippets, checkedAt: Date.now() };
}

export async function fertilizerGuide(
  words: string,
  language: string,
  signal: AbortSignal,
  get: typeof fetch = fetch,
): Promise<{ answer: string; proof?: Evidence } | null> {
  if (!["en", "te", "hi"].includes(language) || !asksFertilizerRules(words)) return null;
  const lang = language as Lang;
  signal.throwIfAborted();
  const cached =
    get === fetch && recent && Date.now() >= recent.checkedAt && Date.now() - recent.checkedAt < 15 * 60_000;
  const notice = cached ? recent : await readNotice(signal, get).catch(() => null);
  signal.throwIfAborted();
  if (!notice) return { answer: unavailable[lang] };
  if (get === fetch) recent = notice;
  const answer = guide[lang];
  return {
    answer,
    proof: {
      answer,
      site: "Press Information Bureau · Department of Fertilizers",
      url: fertilizerNotice,
      quotes: [...notice.quotes],
      checkedAt: notice.checkedAt,
      official: true,
      support: null,
    },
  };
}
