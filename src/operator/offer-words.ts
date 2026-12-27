import { isoDay } from "../when.ts";
import { rupees } from "./market-data.ts";
import type { QuoteBook } from "./markets.ts";
import type { Advantage, AdvantageDecision, evaluateOffer, Pickup } from "./offer.ts";

/** Use one set of numeric fields for the consent prompt and the scheduled condition. */
export function offerQuestion(book: QuoteBook, buyer: Pickup | undefined, c: Advantage | null, browser: boolean) {
  const { quantityKg: kg, item, markets } = book.request;
  const grade = book.offers[0]!.grade;
  const costs = markets
    .map((m) => m.name + " " + m.transport + ", " + m.commissionPct + "%, " + (m.spoilagePct ?? 0) + "%")
    .join(". ");
  let en = `${kg} kg of ${item}, grade ${grade}. Trip cost in rupees, commission and assumed loss per market. ${costs}. `;
  let te = `${kg} కిలోల ${item}, గ్రేడ్ ${grade}. రవాణా రూపాయల్లో, కమీషన్ శాతం, నష్టం శాతం వరుసగా. ${costs}. `;
  let hi = `${kg} किलो ${item}, ग्रेड ${grade}। भाड़ा रुपये में, कमीशन और अनुमानित नुकसान प्रतिशत में। ${costs}। `;
  if (buyer) {
    en += `Buyer collects all ${kg} kg at ₹${buyer.perKg} per kg, total deductions ₹${buyer.deductions}. `;
    te += `వ్యాపారి మొత్తం ${kg} కిలోలు తీసుకుంటారు. కిలోకు ${buyer.perKg} రూపాయలు, మొత్తం కోతలు ${buyer.deductions} రూపాయలు. `;
    hi += `खरीदार पूरे ${kg} किलो ले जाएगा। प्रति किलो ${buyer.perKg} रुपये, कुल कटौती ${buyer.deductions} रुपये। `;
  }
  let about = "";
  if (c) {
    const date = isoDay(c.starts),
      end = new Date(c.deadline + 5.5 * 3600_000).toISOString().slice(11, 16);
    about = `${c.target} beats ${c.baseline} by at least ₹${c.number} net for ${kg} kg of ${item} on ${date} before ${end} IST`;
    if (c.finalAt !== undefined) {
      const at = new Date(c.finalAt + 5.5 * 3600_000).toISOString().slice(11, 16);
      en += `Starting at 7 AM or now if later, I'll check every 30 minutes. ${buyer ? "I'll assume the same buyer offer. " : ""}I'll ${browser ? "ring this tab once" : "try one call"} if ${about}. Otherwise I'll make a final check at ${at} IST and report back even if the target is missed or prices are unavailable. May I make that one attempt before ${end}? Say yes or no.`;
      te += `${date} న ఉదయం 7 నుంచి లేదా ఇప్పటి నుంచి ప్రతి 30 నిమిషాలకు చూస్తాను. ${buyer ? "ఇదే పికప్ ధర అనుకుంటాను. " : ""}${buyer ? "పికప్" : c.baseline} కంటే ${c.target}లో మొత్తం మీద కనీసం ${c.number} రూపాయలు ఎక్కువ మిగిలితే వెంటనే చెబుతాను. లేకపోతే భారత కాలమానం ప్రకారం ${at}కి చివరిసారి చూసి, లక్ష్యం చేరకపోయినా ధరలు దొరకకపోయినా చెబుతాను. ${end} లోపు ${browser ? "ఈ ట్యాబ్‌లో " : ""}ఒకసారి కాల్ చేయనా? అవును లేదా కాదు అని చెప్పండి.`;
      hi += `${date} को सुबह 7 बजे से या अब से हर 30 मिनट में देखूँगी। ${buyer ? "पिकअप का यही भाव मानूँगी। " : ""}${buyer ? "पिकअप" : c.baseline} से ${c.target} में पूरे लोड पर कम से कम ${c.number} रुपये ज़्यादा बचें तो तुरंत बताऊँगी। वरना भारतीय समय ${at} बजे आखिरी बार जाँच कर बताऊँगी, भले ही लक्ष्य पूरा न हो या भाव न मिले। ${end} से पहले ${browser ? "इस टैब में " : ""}एक बार कॉल करूँ? हाँ या नहीं कहिए।`;
      return { en, te, hi, about: about + `. Otherwise final check at ${at} IST, including unavailable prices.` };
    }
    en += `Check every 30 minutes from 7 AM or now if later. ${buyer ? "Assume the same buyer offer until then. " : ""}May I ${browser ? "ring this tab" : "try one call"} if ${about}? Say yes or no.`;
    te += `${date} న ఉదయం 7 నుంచి లేదా ఇప్పటి నుంచి ప్రతి 30 నిమిషాలకు చూస్తాను. ${buyer ? "అప్పటివరకు ఇదే పికప్ ధర అనుకుంటాను. " : ""}భారత కాలమానం ప్రకారం ${end} ముందు ${buyer ? "పికప్" : c.baseline} కంటే ${c.target}లో మొత్తం మీద కనీసం ${c.number} రూపాయలు ఎక్కువ మిగిలితే ${browser ? "ఈ ట్యాబ్‌లో" : "ఒకసారి"} కాల్ చేయనా? అవును లేదా కాదు అని చెప్పండి.`;
    hi += `${date} को सुबह 7 बजे से या अब से हर 30 मिनट पर देखूँगी। ${buyer ? "तब तक पिकअप का यही भाव मानूँगी। " : ""}भारतीय समय ${end} से पहले ${buyer ? "पिकअप" : c.baseline} से ${c.target} में पूरे लोड पर कम से कम ${c.number} रुपये ज़्यादा बचें तो ${browser ? "इस टैब में" : "एक बार"} कॉल करूँ? हाँ या नहीं कहिए।`;
  } else {
    en += "Compare these terms? Say yes or no.";
    te += "ఈ వివరాలతో పోల్చనా? అవును లేదా కాదు అని చెప్పండి.";
    hi += "इन शर्तों पर तुलना करूँ? हाँ या नहीं कहिए।";
  }
  return { en, te, hi, about };
}

/** Short enough for the live timeline. Missing evidence must never imply a loss. */
export function decisionSummary(c: Advantage, check: AdvantageDecision, final: boolean): string {
  if (!("margin" in check))
    return final
      ? "Final check. No verified, comparable prices. The result is unknown."
      : "No verified, comparable prices. Waiting for a fresh check.";
  const change = (check.margin > 0 ? "+" : check.margin < 0 ? "−" : "") + rupees(Math.abs(check.margin));
  const lead = `${c.target} ${change} vs ${c.baseline}.`;
  if (check.met) return `${lead} Target of ${rupees(Math.round(c.number * 100))} reached.`;
  return `${lead} ${rupees(check.shortfall)} short of ${rupees(Math.round(c.number * 100))}. ${final ? "Final check." : "Waiting."}`;
}

/** The final report never turns missing evidence into a price or a shortfall. */
export function finalReport(c: Advantage, check?: Extract<AdvantageDecision, { shortfall: number }>) {
  if (!check)
    return {
      en: `Final update. I could not verify comparable prices for ${c.target} today. I cannot tell whether your target was met. Check with the market before travelling.`,
      te: `చివరి సమాచారం. ఈ రోజు ${c.target}లో పోల్చదగిన ధరలు నిర్ధారించలేకపోయాను. లక్ష్యం చేరిందో లేదో చెప్పలేను. బయలుదేరే ముందు మార్కెట్‌లో అడగండి.`,
      hi: `अंतिम सूचना। आज ${c.target} में तुलना के लिए सही भाव की पुष्टि नहीं हो सकी। लक्ष्य पूरा हुआ या नहीं, कह नहीं सकती। जाने से पहले मंडी से पूछ लें।`,
    };
  const { target, baseline, margin, shortfall } = check;
  const difference = Math.abs(margin);
  return {
    en: `Final update. After costs, ${c.target} is estimated at ${rupees(target)} against ${rupees(baseline)} for ${c.baseline}. ${margin === 0 ? "They are equal" : `${c.target} pays an estimated ${rupees(difference)} ${margin > 0 ? "more" : "less"}`}. That falls ${rupees(shortfall)} short of your ₹${c.number} target. Mandi Bhav India is a private source. Confirm prices before travelling.`,
    te: `చివరి సమాచారం. ఖర్చుల తర్వాత ${c.target}లో అంచనా ${target / 100} రూపాయలు. ${c.pickup ? "పికప్" : c.baseline} అంచనా ${baseline / 100} రూపాయలు. ${margin === 0 ? "రెండూ సమానం" : `${c.target}లో ${difference / 100} రూపాయలు ${margin > 0 ? "ఎక్కువ" : "తక్కువ"}`}. మీ లక్ష్యం ${c.number} రూపాయలకు ఇంకా ${shortfall / 100} రూపాయలు తక్కువ. మండీ భావ్ ఇండియా ప్రైవేట్ వెబ్‌సైట్ నుంచి ధరలు. బయలుదేరే ముందు నిర్ధారించుకోండి.`,
    hi: `अंतिम सूचना। खर्च के बाद ${c.target} का अनुमान ${target / 100} रुपये और ${c.pickup ? "पिकअप" : c.baseline} का ${baseline / 100} रुपये है। ${margin === 0 ? "दोनों बराबर हैं" : `${c.target} में ${difference / 100} रुपये ${margin > 0 ? "ज़्यादा" : "कम"} हैं`}। आपके ${c.number} रुपये के लक्ष्य से ${shortfall / 100} रुपये कम हैं। भाव मंडी भाव इंडिया की निजी वेबसाइट से हैं। जाने से पहले पुष्टि करें।`,
  };
}

export function offerAnswer({ best, date, net, gap, target }: NonNullable<ReturnType<typeof evaluateOffer>>) {
  const amount = Math.abs(gap);
  // The algebraic matching rate can be below the existing offer, even zero.
  // Only read it as a counteroffer when it would actually improve pickup.
  const counter = gap > 0 && target <= 100_000_000;
  const en = counter
    ? "With these deductions, ask for at least " + rupees(target) + " per kg."
    : gap > 0
      ? "Check the weight and charges again."
      : "Keep the existing offer or ask for more.";
  const te = counter
    ? "ఇవే కోతలతో కిలోకు కనీసం " + target / 100 + " రూపాయలు అడగండి."
    : gap > 0
      ? "బరువు, కోతలు సరిచూడండి."
      : "ప్రస్తుత ధర తగ్గించాల్సిన అవసరం లేదు.";
  const hi = counter
    ? "इसी कटौती पर कम से कम " + target / 100 + " रुपये प्रति किलो माँगें।"
    : gap > 0
      ? "वज़न और कटौती फिर जाँचें।"
      : "मौजूदा भाव घटाने की ज़रूरत नहीं है।";
  const loss = best.net < 0;
  return {
    en: `On ${date}, pickup leaves ${rupees(net)}. ${loss ? "Even the best trip loses " + rupees(-best.net) : "The best mandi estimate is " + rupees(best.net)} at ${best.name}. ${gap ? (gap > 0 ? best.name : "Pickup") + " leads by " + rupees(amount) : "Both estimates are equal"}. ${en} Confirm the grade and price. You can ask, “What should I say to the buyer?”`,
    te: `${date} న పికప్‌లో ${net / 100} రూపాయలు మిగులుతాయి. ${loss ? best.name + "కు వెళ్లినా " + -best.net / 100 + " రూపాయల నష్టం" : "మార్కెట్లలో అత్యధిక అంచనా " + best.name + "లో " + best.net / 100 + " రూపాయలు"}. ${gap ? (gap > 0 ? best.name + "లో" : "పికప్‌లో") + " " + amount / 100 + " రూపాయలు ఎక్కువ" : "రెండూ సమానం"}. ${te} గ్రేడ్, ధర నిర్ధారించుకోండి. “వ్యాపారికి ఏం చెప్పాలి?” అని అడగవచ్చు.`,
    hi: `${date} को पिकअप से ${net / 100} रुपये बचेंगे। ${loss ? best.name + " में भी " + -best.net / 100 + " रुपये का नुकसान है" : "मंडियों में सबसे अधिक अनुमान " + best.name + " में " + best.net / 100 + " रुपये है"}। ${gap ? (gap > 0 ? best.name : "पिकअप") + " में " + amount / 100 + " रुपये ज़्यादा" : "दोनों बराबर हैं"}। ${hi} ग्रेड और भाव पक्का करें। आप पूछ सकते हैं, “खरीदार से क्या कहूँ?”`,
  };
}
