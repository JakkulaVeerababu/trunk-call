import { validComparison, type Comparison, type NetCondition } from "./markets.ts";
import { label, rupees } from "./market-data.ts";

/** The web form is an editable sentence. Only its unambiguous grammar skips translation and planning. */
export function comparisonDraft(text: string): Comparison | null {
  const draft = /^Compare net proceeds for (\d+(?:\.\d+)?) kg of ([^,]+?)(?:, grade ([^,]+?))? at (.+)\. Use comparable mandi prices\.$/i.exec(text);
  if (!draft) return null;
  const request: Comparison = { quantityKg: Number(draft[1]), item: draft[2]!, grade: draft[3] ?? "", markets: [] };
  for (const route of draft[4]!.split(/\s+and\s+(?=[^,]+,)/i)) {
    const row = /^([^,]+), ([^,]+), ([^,]+) \(₹(\d+(?:\.\d+)?) per trip, (\d+(?:\.\d+)?)% commission\)$/i.exec(route);
    if (!row) return null;
    request.markets.push({ name: row[1]!, district: row[2]!, state: row[3]!, transport: Number(row[4]), commissionPct: Number(row[5]) });
  }
  return validComparison(request) ? request : null;
}

/** Model output carries no quote, grade, location, or previous costs. Apply a small checked patch by market name. */
export function reviseMarkets(before: Comparison, args: Record<string, unknown>): Comparison | null {
  const { quantityKg, changes } = args;
  if (Object.keys(args).some(k => k !== "quantityKg" && k !== "changes") ||
      !Array.isArray(changes) || changes.length > 8 || typeof quantityKg !== "number") return null;
  const next = structuredClone(before);
  if (quantityKg !== -1) next.quantityKg = quantityKg;
  const seen = new Set<string>();
  for (const change of changes) {
    if (!change || typeof change !== "object" || Object.keys(change).length !== 3) return null;
    const { market, field, amount } = change;
    if (typeof market !== "string" || typeof amount !== "number" || (field !== "transport" && field !== "commissionPct")) return null;
    const match = next.markets.find(m => label(m.name) === label(market));
    const key = label(market) + "/" + field;
    if (!match || seen.has(key)) return null;
    seen.add(key);
    if (field === "transport") match.transport = amount;
    else match.commissionPct = amount;
  }
  if (!validComparison(next) || (quantityKg === -1 && !changes.length)) return null;
  return next;
}

/** Keep the words intact. Only normalize spoken-command punctuation and local numerals. */
function utterance(text: string): string {
  return text.normalize("NFC").replace(/([్्])[\u200c\u200d]/gu, "$1").trim().replace(/\s+/g, " ").replace(/[.!।]$/, "")
    .replace(/[౦-౯०-९]/gu, d => String(d.charCodeAt(0) - (d >= "౦" ? 0x0c66 : 0x0966)));
}

function rupeeValue(text: string): number | null {
  return /^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text) ? Number(text.replaceAll(",", "")) : null;
}

/** Explicit corrections are local. Every clause must be understood before we apply any of them. */
export function revisionDraft(text: string) {
  const line = utterance(text);
  const load = /^(?:నా |ఈ )?(?:లోడ్|లోడును|బరువు|load)(?:ను|ని| ను| ని)? (\d+(?:\.\d+)?)\s*(?:కిలోలకు|కిలోలుగా|కిలోలు|kg|kilos?)(?: కి| కు)? (?:మార్చండి|మార్చు|చేయండి|చేయి|సెట్ చేయండి|change చేయండి)$/iu.exec(line)
    ?? /^(?:naa? |ee )?load(?: ni| nu)? (\d+(?:\.\d+)?)\s*(?:kg|kilos?|kilolu|kilolaku)(?: ki| ku)? (?:marchu|maarchu|maa?rchandi|(?:change |set )?che(?:y|yi|yandi))$/i.exec(line)
    ?? /^(?:मेरा |मेरे |इस )?(?:लोड|वजन|वज़न|load)(?: को)? (\d+(?:\.\d+)?)\s*(?:किलो|किलोग्राम|kg)(?: में)? (?:कर दो|करो|कर दें|कर दीजिए|कर दीजिये|बदल दो|बदल दें|बदल दीजिए)$/iu.exec(line);
  if (load) return { quantityKg: Number(load[1]), changes: [] };
  const command = /^(?:change|update|make|set) (.+)$/i.exec(line);
  if (!command) return null;
  let quantityKg = -1;
  const changes = [];
  for (const part of command[1]!.split(/\s+and\s+/i)) {
    const weight = /^(?:my |the )?(?:load|quantity|weight) (?:to )?(\d+(?:\.\d+)?) (?:kg|kilos?|kilograms?)$/i.exec(part);
    if (weight && quantityKg === -1) {
      quantityKg = Number(weight[1]);
      continue;
    }
    const cost = /^([A-Z][\w .()&'-]{0,63}?) (?:transport|freight|trip cost) to (?:₹\s*)?([\d,.]+)(?: rupees)?$/i.exec(part);
    const fee = /^([A-Z][\w .()&'-]{0,63}?) commission to (\d+(?:\.\d+)?)\s*(?:%|percent)$/i.exec(part);
    if (cost) {
      const amount = rupeeValue(cost[2]!);
      if (amount === null) return null;
      changes.push({ market: cost[1]!, field: "transport", amount });
    } else if (fee) changes.push({ market: fee[1]!, field: "commissionPct", amount: Number(fee[2]) });
    else return null;
  }
  return { quantityKg, changes };
}

export function requestedThreshold(text: string): number | null {
  const line = utterance(text);
  const alert = /^call me when the (?:best|highest) net proceeds for this load exceed (?:₹\s*)?([\d,]+(?:\.\d+)?)\s*(?:rupees)?$/i.exec(line)
    ?? /^ఈ (?:లోడ్|లోడు|load)(?:కు|కి| కి| కు)? (?:అత్యధిక|గరిష్ఠ|బెస్ట్|best) (?:నికర ఆదాయం|నికర మొత్తం|నికర రాబడి|నెట్ అమౌంట్|net proceeds|net amount) ₹?([\d,.]+) (?:రూపాయలు|రూపాయలు కంటే|rupees) దాటితే (?:నాకు )?(?:ఫోన్|కాల్|call) (?:చేయండి|చేయి)$/iu.exec(line)
    ?? /^ee load(?: ki| ku)? (?:best|highest) net (?:proceeds|amount) ₹?([\d,.]+) (?:rupees|rupayalu) daa?tithe (?:naaku |naku )?(?:call|phone) che(?:y|yi|yandi)$/i.exec(line)
    ?? /^(?:जब )?इस (?:लोड|खेप|load) (?:की|का|के लिए) (?:सबसे ज़्यादा|सबसे ज्यादा|अधिकतम|best) (?:शुद्ध कमाई|शुद्ध आय|शुद्ध रकम|नेट कमाई|net proceeds|net amount) ₹?([\d,.]+) (?:रुपये|रुपए|rupees) से (?:ऊपर|अधिक|ज्यादा|ज़्यादा) (?:हो|हो जाए|जाए) (?:तो )?(?:मुझे )?(?:कॉल|फोन|फ़ोन|call) (?:करना|करो|करें|कर दीजिए)$/iu.exec(line);
  return alert ? rupeeValue(alert[1]!) : null;
}

/** A yes with corrections, hesitation, or a negation is never enough to start a watcher. */
export function confirmedAlert(text: string): boolean {
  return /^(?:yes(?: please)?|అవును(?:,? (?:కాల్|ఫోన్) చేయండి)?|avunu(?:,? call cheyandi)?|(?:हाँ|हां)(?:,? (?:जी|कॉल करें|फोन करें))?|जी (?:हाँ|हां)|haan|हो|ஆம்|ಹೌದು|അതെ|হ্যাঁ|હા|ਹਾਂ|ହଁ)$/iu.test(utterance(text));
}

export function thresholdSummary(request: Comparison, condition: NetCondition, language = "en") {
  const charges = request.markets.map(m => m.name + " " + rupees(Math.round(m.transport * 100)) + " transport, " + m.commissionPct + "% commission").join(". ");
  const about = "the best estimated net for " + request.quantityKg + " kg of " + request.item + " (" + condition.grade + ") at " +
    request.markets.map(m => m.name).join(", ") + " exceeds " + rupees(Math.round(condition.number * 100));
  const question = "Call once when " + about + "? " + charges +
    ". I will use only same-day quotes after these charges, excluding other costs. I will check every three hours for up to 14 days. Say yes or no.";
  const load = request.quantityKg, item = request.item, grade = condition.grade, target = condition.number;
  const localized = language === "te"
    ? `${load} కిలోల ${item}, గ్రేడ్ ${grade}. ` +
      request.markets.map(m => `${m.name} రవాణా ${m.transport} రూపాయలు, కమీషన్ ${m.commissionPct} శాతం.`).join(" ") +
      ` ఈ ఖర్చులు తీసివేశాక అత్యధిక నికర అంచనా ${target} రూపాయలు దాటితే ఒక్కసారి కాల్ చేయాలా? ఇతర ఖర్చులు కలపను. అన్ని మార్కెట్లలో ఆ రోజు ధరలే వాడతాను. 14 రోజుల వరకు ప్రతి 3 గంటలకు చూస్తాను. అవును లేదా కాదు అని చెప్పండి.`
    : language === "hi"
    ? `${load} किलो ${item}, ग्रेड ${grade}। ` +
      request.markets.map(m => `${m.name} का भाड़ा ${m.transport} रुपये, कमीशन ${m.commissionPct} प्रतिशत।`).join(" ") +
      ` ये खर्च काटकर सबसे ज़्यादा अनुमानित शुद्ध कमाई ${target} रुपये से ऊपर हो तो एक बार कॉल करूँ? बाकी खर्च शामिल नहीं हैं। सभी मंडियों के उसी दिन के भाव लूँगा। 14 दिन तक हर 3 घंटे में जाँच करूँगा। हाँ या नहीं कहिए।`
    : null;
  return { question, about, localized };
}
