import { isoDay } from "../when.ts";
import { label, rupees } from "./market-data.ts";
import { type Comparison, type NetCondition, validComparison } from "./markets.ts";

// Only the closed, editable Telugu/Hindi form templates may supply these place hints.
// A free-form request, an extra clause or a changed market goes through the regular planner.
const farmPlaces: Record<string, [string, string]> = {
  మదనపల్లె: ["Madanapalle", "Annamayya"],
  मदनपल्ली: ["Madanapalle", "Annamayya"],
  ములకలచెరువు: ["Mulakalacheruvu", "Annamayya"],
  मुलकलचेरुवु: ["Mulakalacheruvu", "Annamayya"],
  చిత్తూరు: ["Chittoor", "Chittoor"],
  चित्तूर: ["Chittoor", "Chittoor"],
  తిరుపతి: ["Tirupati", "Tirupati"],
  तिरुपति: ["Tirupati", "Tirupati"],
};
const farmCrops: Record<string, string> = {
  టమాటాలు: "Tomato",
  टमाटर: "Tomato",
  ఉల్లిపాయలు: "Onion",
  प्याज़: "Onion",
  బంగాళాదుంపలు: "Potato",
  आलू: "Potato",
};
function nativeComparison(text: string): Comparison | null {
  const te = /^(\d+(?:\.\d+)?) కిలోల (\S+)\. (.+)\. ఒకే రోజు ఒకే గ్రేడ్ ధరలతో నికర ఆదాయం పోల్చండి\.$/u.exec(text);
  const match = te ?? /^(\d+(?:\.\d+)?) किलो (\S+)। (.+)। एक ही दिन और ग्रेड के भाव से शुद्ध कमाई की तुलना करें।$/u.exec(text);
  if (!match || !Object.hasOwn(farmCrops, match[2]!)) return null;
  const request: Comparison = { quantityKg: Number(match[1]), item: farmCrops[match[2]!]!, grade: "", markets: [] };
  for (const line of match[3]!.split(te ? ". " : "। ")) {
    const part = te
      ? /^(\S+) రవాణా ₹(\d+(?:\.\d+)?), కమీషన్ (\d+(?:\.\d+)?)%, నష్టం (\d+(?:\.\d+)?)%$/u.exec(line)
      : /^(\S+) भाड़ा ₹(\d+(?:\.\d+)?), कमीशन (\d+(?:\.\d+)?)%, खराबा (\d+(?:\.\d+)?)%$/u.exec(line);
    if (!part || !Object.hasOwn(farmPlaces, part[1]!)) return null;
    const [name, district] = farmPlaces[part[1]!]!;
    request.markets.push({
      name,
      district,
      state: "Andhra Pradesh",
      transport: Number(part[2]),
      commissionPct: Number(part[3]),
      ...(Number(part[4]) ? { spoilagePct: Number(part[4]) } : {}),
    });
  }
  return validComparison(request) ? request : null;
}

/** The web form is an editable sentence. Only its unambiguous grammar skips translation and planning. */
export function comparisonDraft(text: string): Comparison | null {
  const draft =
    /^Compare net proceeds for (\d+(?:\.\d+)?) kg of ([^,]+?)(?:, grade ([^,]+?))? at (.+)\. Use comparable mandi prices\.$/i.exec(
      text,
    );
  if (!draft) return nativeComparison(text);
  const request: Comparison = { quantityKg: Number(draft[1]), item: draft[2]!, grade: draft[3] ?? "", markets: [] };
  for (const route of draft[4]!.split(/\s+and\s+(?=[^,]+,)/i)) {
    const row =
      /^([^,]+), ([^,]+), ([^,]+) \(₹(\d+(?:\.\d+)?) per trip, (\d+(?:\.\d+)?)% commission(?:, (\d+(?:\.\d+)?)% spoilage)?\)$/i.exec(
        route,
      );
    if (!row) return null;
    request.markets.push({
      name: row[1]!,
      district: row[2]!,
      state: row[3]!,
      transport: Number(row[4]),
      commissionPct: Number(row[5]),
      ...(Number(row[6]) ? { spoilagePct: Number(row[6]) } : {}),
    });
  }
  return validComparison(request) ? request : null;
}

/** Model output carries no quote, grade, location, or previous costs. Apply a small checked patch by market name. */
export function reviseMarkets(before: Comparison, args: Record<string, unknown>): Comparison | null {
  const { quantityKg, changes } = args;
  if (
    Object.keys(args).some((k) => k !== "quantityKg" && k !== "changes") ||
    !Array.isArray(changes) ||
    changes.length > 12 ||
    typeof quantityKg !== "number"
  )
    return null;
  const next = structuredClone(before);
  if (quantityKg !== -1) next.quantityKg = quantityKg;
  const seen = new Set<string>();
  for (const change of changes) {
    if (!change || typeof change !== "object" || Object.keys(change).length !== 3) return null;
    const { market, field, amount } = change;
    if (
      typeof market !== "string" ||
      typeof amount !== "number" ||
      (field !== "transport" && field !== "commissionPct" && field !== "spoilagePct")
    )
      return null;
    const match = next.markets.find((m) => label(m.name) === label(market));
    const key = label(market) + "/" + field;
    if (!match || seen.has(key)) return null;
    seen.add(key);
    if (field === "transport") match.transport = amount;
    else if (field === "spoilagePct") match.spoilagePct = amount;
    else match.commissionPct = amount;
  }
  if (!validComparison(next) || (quantityKg === -1 && !changes.length)) return null;
  return next;
}

/** Keep the words intact. Only normalize spoken-command punctuation and local numerals. */
export function utterance(text: string): string {
  return text
    .normalize("NFC")
    .replace(/([్्])[\u200c\u200d]/gu, "$1")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!।]$/, "")
    .replace(/[౦-౯०-९]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0x0c66 : 0x0966)));
}

export function rupeeValue(text: string): number | null {
  return /^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)
    ? Number(text.replaceAll(",", ""))
    : null;
}

/** Spoken repairs only. Never normalize a negative confirmation or a watch
 * request into permission. Preserve the old number for a same-field check. */
export function correctedAssumption(line: string): { text: string; previous?: string } {
  const text = line
    .replace(/^(?:no|actually|correction|sorry|i meant|లేదు|కాదు|కరెక్షన్|नहीं|नही|गलती से)[,:]?\s+/u, "")
    .replace(/^(?:the |my )/u, "")
    .replace(
      /(?:\s+(?:గా లెక్కించు|గా తీసుకో|గా తీసుకోండి|అనుకోండి|అనుకో|గా మార్చండి|కి మార్చండి|కి మార్చు|గా మార్చు|తీసుకోండి|గా పెట్టండి|చేయండి|cheyandi|anuko|कर दो|कर दीजिए|मान लो|मान लीजिए|रखो|करो|करें|kar do|instead))$/u,
      "",
    )
    .replace(
      /^(?:change|correct|make|set) (?:the )?((?:truck )?(?:fare|transport|pickup rate|commission|spoilage|deductions)) to /u,
      "$1 ",
    );
  // Commas as thousands separators must never split into separate amounts.
  const after = /^([^0-9]+?)₹?\s*(\d[\d,.]*)\s*,? not ₹?\s*(\d[\d,.]*)$/u.exec(text);
  if (after) return { text: after[1]!.trimEnd() + " " + after[2]!.replace(/,$/u, ""), previous: after[3] };
  const before = /^([^0-9]+?)₹?\s*(\d[\d,.]*) (?:కాదు|కాదండి|नहीं|नही|kaadu|nahi)[, ]+₹?\s*(\d[\d,.]*)$/u.exec(text);
  if (before) return { text: before[1]!.trimEnd() + " " + before[3]!, previous: before[2] };
  return { text };
}

/** Closed templates can be handled without a language model. An unstated deduction is not zero. */
export function pickupDraft(words: string) {
  // Saaras codemix can emit Latin units joined to a Telugu suffix, e.g.
  // "Pickup ధర kg-కు ₹29". Keep every amount and charge explicit.
  const line = utterance(words)
    .replace(/(?:kg|కేజీ|కేజి)[\s\u2010\u2011-]*(?:కు|కి)(?=\s)/giu, "కిలోకు")
    .replace(/₹\s+(?=[0-9])/gu, "₹");
  const offer =
    /^(?:compare pickup at|(?:a |the )?(?:buyer|trader) (?:offers|offered)(?: pickup at)?) ₹?\s*([\d,.]+)\s*(?:rupees )?(?:per kg|\/kg|per kilo)(?:,? with)? (?:₹?\s*([\d,.]+)\s*(?:rupees )?|no )(?:total )?deductions$/i.exec(
      line,
    ) ??
    /^(?:పికప్|pickup) (?:ధర|రేటు|రేట్|rate) (?:కిలోకు|కిలోకి|kg కి|kiloki|kilo ki) ₹?([\d,.]+?)(?: రూపాయలు| rupees)?,? (?:మొత్తం కోతలు|కోతలు|total deductions|deductions) ₹?([\d,.]+?)(?: రూపాయలు| rupees)?[.,]? (?:పోల్చండి|compare చేయండి|compare cheyandi)$/iu.exec(
      line,
    ) ??
    /^(?:पिकअप|pickup) (?:भाव|रेट|rate) ₹?([\d,.]+) (?:प्रति किलो|per kg),? (?:कुल कटौती|total deductions) ₹?([\d,.]+?)[।,]? (?:तुलना करें|compare करें)$/iu.exec(
      line,
    );
  if (!offer) return null;
  return { perKg: rupeeValue(offer[1]!), deductions: rupeeValue(offer[2] ?? "0") };
}

const locationName = (s: string) =>
  /^(pickup|పికప్|पिकअप)$/iu.test(s) ? "pickup" : Object.hasOwn(farmPlaces, s) ? farmPlaces[s]![0] : s;

export function advantageDraft(words: string, now = Date.now()) {
  const raw = utterance(words);
  // Parse a complete affirmative suffix only. A qualifier such as "don't call
  // me either way" must never grant permission for an extra outcome.
  const line = raw.replace(
    /[.,।]? (?:call me either way|(?:otherwise|if not)[,]? (?:still )?(?:call me|let me know)|లేకపోయినా (?:చెప్పండి|చెప్పు|కాల్ చేయండి|ఫోన్ చేయండి)|नहीं हुआ तो भी (?:बताइए|बताएं|कॉल करें))$/iu,
    "",
  );
  const eitherWay = line !== raw;
  if (eitherWay && /\bonly if\b/i.test(line)) return null;
  const request =
    /^(today|tomorrow),? before (\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)),? call me (?:only )?if (?:travel(?:l)?ing|going) to ([a-z][a-z .'-]{0,62}?) (?:will |would )?(?:earn|pay) me at least ₹?\s*([\d,.]+)(?: rupees)? more than (?:selling locally|the local offer|pickup)$/i.exec(
      line,
    );
  if (request) {
    return advantageDraft(
      "Call me " +
        request[1] +
        " before " +
        request[2] +
        " if " +
        request[3] +
        " beats pickup by at least ₹" +
        request[4] +
        (eitherWay ? ". Call me either way" : ""),
      now,
    );
  }
  const en =
    /^call me (today|tomorrow) before (\d{1,2})(?::([0-5]\d))?\s*(am|pm) if ([a-z][a-z .'-]{0,62}) beats ([a-z][a-z .'-]{0,62}) by at least ₹?\s*([\d,.]+)(?: rupees)?$/i.exec(
      line,
    );
  const local =
    /^(రేపు|ఈ రోజు|repu|reepu|tomorrow|today) (?:ఉదయం|morning) (\d{1,2}) (?:గంటల ముందు|lopu|loope|lopala|లోపు) (\S+) (?:కంటే|kante) (\S+?)(?:లో| లో| lo) (?:కనీసం|at least|kaneesam) ₹?([\d,.]+)(?: రూపాయలు| rupees)? (?:ఎక్కువ వస్తే|ekkuva vaste|ekkuva vasthe) (?:కాల్|ఫోన్|call) (?:చేయండి|చేయి|cheyandi|cheyi)$/iu.exec(
      line,
    ) ??
    /^(कल|आज) सुबह (\d{1,2}) बजे से पहले (\S+) से (\S+) में कम से कम ₹?([\d,.]+) (?:ज़्यादा|ज्यादा) मिले तो कॉल करें$/u.exec(line);
  const match = en ?? local;
  if (!match) return null;
  const hour = Number(match[2]);
  if (hour < 1 || hour > 12) return null;
  const date = isoDay(now + (/^(?:tomorrow|రేపు|repu|reepu|कल)$/iu.test(match[1]!) ? 86_400_000 : 0));
  const before =
    String((hour % 12) + (en?.[4]?.toLowerCase() === "pm" ? 12 : 0)).padStart(2, "0") + ":" + (en?.[3] ?? "00");
  return {
    date,
    before,
    target: locationName(match[en ? 5 : 4]!),
    baseline: locationName(match[en ? 6 : 3]!),
    minimum: rupeeValue(match[en ? 7 : 5]!),
    ...(eitherWay ? { eitherWay: true } : {}),
  };
}

/** Explicit corrections are local. Every clause must be understood before we apply any of them. */
export function revisionDraft(text: string) {
  const line = utterance(text);
  const load =
    /^(?:నా |ఈ )?(?:లోడ్|లోడును|బరువు|load)(?:ను|ని| ను| ని)? (\d+(?:\.\d+)?)\s*(?:కిలోలకు|కిలోలుగా|కిలోలు|kg|kilos?)(?: కి| కు)? (?:మార్చండి|మార్చు|చేయండి|చేయి|సెట్ చేయండి|change చేయండి)$/iu.exec(
      line,
    ) ??
    /^(?:naa? |ee )?load(?: ni| nu)? (\d+(?:\.\d+)?)\s*(?:kg|kilos?|kilolu|kilolaku)(?: ki| ku)? (?:marchu|maarchu|maa?rchandi|(?:change |set )?che(?:y|yi|yandi))$/i.exec(
      line,
    ) ??
    /^(?:मेरा |मेरे |इस )?(?:लोड|वजन|वज़न|load)(?: को)? (\d+(?:\.\d+)?)\s*(?:किलो|किलोग्राम|kg)(?: में)? (?:कर दो|करो|कर दें|कर दीजिए|कर दीजिये|बदल दो|बदल दें|बदल दीजिए)$/iu.exec(
      line,
    );
  if (load) return { quantityKg: Number(load[1]), changes: [] };
  const command = /^(?:change|update|make|set) (.+)$/i.exec(line);
  if (!command) return null;
  let quantityKg = -1;
  const changes = [];
  for (const part of command[1]!.split(/\s+and\s+/i)) {
    const weight = /^(?:my |the )?(?:load|quantity|weight) (?:to )?(\d+(?:\.\d+)?) (?:kg|kilos?|kilograms?)$/i.exec(
      part,
    );
    if (weight && quantityKg === -1) {
      quantityKg = Number(weight[1]);
      continue;
    }
    const cost = /^([A-Z][\w .()&'-]{0,63}?) (?:transport|freight|trip cost) to (?:₹\s*)?([\d,.]+)(?: rupees)?$/i.exec(
      part,
    );
    const fee = /^([A-Z][\w .()&'-]{0,63}?) (commission|spoilage) to (\d+(?:\.\d+)?)\s*(?:%|percent)$/i.exec(part);
    if (cost) {
      const amount = rupeeValue(cost[2]!);
      if (amount === null) return null;
      changes.push({ market: cost[1]!, field: "transport", amount });
    } else if (fee)
      changes.push({
        market: fee[1]!,
        field: fee[2]!.toLowerCase() === "spoilage" ? "spoilagePct" : "commissionPct",
        amount: Number(fee[3]),
      });
    else return null;
  }
  return { quantityKg, changes };
}

export function requestedThreshold(text: string): number | null {
  const line = utterance(text);
  const alert =
    /^call me when the (?:best|highest) net proceeds for this load exceed (?:₹\s*)?([\d,]+(?:\.\d+)?)\s*(?:rupees)?$/i.exec(
      line,
    ) ??
    /^ఈ (?:లోడ్|లోడు|load)(?:కు|కి| కి| కు)? (?:అత్యధిక|గరిష్ఠ|బెస్ట్|best) (?:నికర ఆదాయం|నికర మొత్తం|నికర రాబడి|నెట్ అమౌంట్|net proceeds|net amount) ₹?([\d,.]+) (?:రూపాయలు|రూపాయలు కంటే|rupees) దాటితే (?:నాకు )?(?:ఫోన్|కాల్|call) (?:చేయండి|చేయి)$/iu.exec(
      line,
    ) ??
    /^ee load(?: ki| ku)? (?:best|highest) net (?:proceeds|amount) ₹?([\d,.]+) (?:rupees|rupayalu) daa?tithe (?:naaku |naku )?(?:call|phone) che(?:y|yi|yandi)$/i.exec(
      line,
    ) ??
    /^(?:जब )?इस (?:लोड|खेप|load) (?:की|का|के लिए) (?:सबसे ज़्यादा|सबसे ज्यादा|अधिकतम|best) (?:शुद्ध कमाई|शुद्ध आय|शुद्ध रकम|नेट कमाई|net proceeds|net amount) ₹?([\d,.]+) (?:रुपये|रुपए|rupees) से (?:ऊपर|अधिक|ज्यादा|ज़्यादा) (?:हो|हो जाए|जाए) (?:तो )?(?:मुझे )?(?:कॉल|फोन|फ़ोन|call) (?:करना|करो|करें|कर दीजिए)$/iu.exec(
      line,
    );
  return alert ? rupeeValue(alert[1]!) : null;
}

/** A yes with corrections, hesitation, or a negation is never enough to start a watcher. */
export function confirmedAlert(text: string): boolean {
  return /^(?:(?:yes|yeah)(?: please)?|(?:అవును(?: అండి)?|అవునండి)(?:,? (?:కాల్|ఫోన్) చేయండి)?|avunu(?:,? call cheyandi)?|(?:हाँ|हां)(?:,? (?:जी|कॉल करें|फोन करें))?|जी (?:हाँ|हां)|haan|हो|ஆம்|ಹೌದು|അതെ|হ্যাঁ|હા|ਹਾਂ|ହଁ)$/iu.test(
    utterance(text),
  );
}

export function thresholdSummary(request: Comparison, condition: NetCondition, language = "en") {
  const charges = request.markets
    .map(
      (m) =>
        m.name +
        " " +
        rupees(Math.round(m.transport * 100)) +
        " transport, " +
        m.commissionPct +
        "% commission" +
        (m.spoilagePct ? " and " + m.spoilagePct + "% assumed spoilage" : ""),
    )
    .join(". ");
  const about =
    "the best estimated net for " +
    request.quantityKg +
    " kg of " +
    request.item +
    " (" +
    condition.grade +
    ") at " +
    request.markets.map((m) => m.name).join(", ") +
    " exceeds " +
    rupees(Math.round(condition.number * 100));
  const question =
    "Call once when " +
    about +
    "? " +
    charges +
    ". I will use only same-day quotes after these charges, excluding other costs. I will check every three hours for up to 14 days. Say yes or no.";
  const load = request.quantityKg,
    item = request.item,
    grade = condition.grade,
    target = condition.number;
  const localized =
    language === "te"
      ? `${load} కిలోల ${item}, గ్రేడ్ ${grade}. ` +
        request.markets
          .map(
            (m) =>
              `${m.name} రవాణా ${m.transport} రూపాయలు, కమీషన్ ${m.commissionPct} శాతం.` +
              (m.spoilagePct ? ` నష్టం ${m.spoilagePct} శాతంగా అంచనా.` : ""),
          )
          .join(" ") +
        ` ఈ ఖర్చులు తీసివేశాక అత్యధిక నికర అంచనా ${target} రూపాయలు దాటితే ఒక్కసారి కాల్ చేయాలా? ఇతర ఖర్చులు కలపను. అన్ని మార్కెట్లలో ఆ రోజు ధరలే వాడతాను. 14 రోజుల వరకు ప్రతి 3 గంటలకు చూస్తాను. అవును లేదా కాదు అని చెప్పండి.`
      : language === "hi"
        ? `${load} किलो ${item}, ग्रेड ${grade}। ` +
          request.markets
            .map(
              (m) =>
                `${m.name} का भाड़ा ${m.transport} रुपये, कमीशन ${m.commissionPct} प्रतिशत।` +
                (m.spoilagePct ? ` अनुमानित खराबा ${m.spoilagePct} प्रतिशत।` : ""),
            )
            .join(" ") +
          ` ये खर्च काटकर सबसे ज़्यादा अनुमानित शुद्ध कमाई ${target} रुपये से ऊपर हो तो एक बार कॉल करूँ? बाकी खर्च शामिल नहीं हैं। सभी मंडियों के उसी दिन के भाव लूँगा। 14 दिन तक हर 3 घंटे में जाँच करूँगा। हाँ या नहीं कहिए।`
        : null;
  return { question, about, localized };
}
