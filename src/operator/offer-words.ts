import { rupees } from "./market-data.ts";
import type { QuoteBook } from "./markets.ts";
import type { Advantage, evaluateOffer, Pickup } from "./offer.ts";
import { isoDay } from "../when.ts";

/** Use one set of numeric fields for the consent prompt and the scheduled condition. */
export function offerQuestion(book: QuoteBook, buyer: Pickup | undefined, c: Advantage | null, browser: boolean) {
  const { quantityKg: kg, item, markets } = book.request;
  const grade = book.offers[0]!.grade;
  const costs = markets.map(m => m.name + " " + m.transport + ", " + m.commissionPct + "%, " + (m.spoilagePct ?? 0) + "%").join(". ");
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
    const date = isoDay(c.starts), end = new Date(c.deadline + 5.5 * 3600_000).toISOString().slice(11, 16);
    about = `${c.target} beats ${c.baseline} by at least ₹${c.number} net for ${kg} kg of ${item} on ${date} before ${end} IST`;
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

export function offerAnswer({ best, date, net, gap, target }: NonNullable<ReturnType<typeof evaluateOffer>>) {
  const amount = Math.abs(gap);
  return {
    en: `On ${date}, pickup leaves ${rupees(net)}. The best mandi estimate is ${rupees(best.net)} at ${best.name}. ${gap ? (gap > 0 ? best.name : "Pickup") + " leads by " + rupees(amount) : "Both estimates are equal"}. With these deductions, a pickup price of ${rupees(target)} per kg would match or beat that estimate. Confirm the grade and final price with the buyer.`,
    te: `${date} న పికప్‌లో ${net / 100} రూపాయలు మిగులుతాయి. మార్కెట్లలో అత్యధిక అంచనా ${best.name}లో ${best.net / 100} రూపాయలు. ${gap ? (gap > 0 ? best.name + "లో" : "పికప్‌లో") + " " + amount / 100 + " రూపాయలు ఎక్కువ" : "రెండూ సమానం"}. ఇవే కోతలతో కిలోకు కనీసం ${target / 100} రూపాయలు అడిగితే ఆ మార్కెట్ అంచనాకు సరిపోతుంది. గ్రేడ్, తుది ధరను వ్యాపారితో నిర్ధారించుకోండి.`,
    hi: `${date} को पिकअप से ${net / 100} रुपये बचेंगे। मंडियों में सबसे अधिक अनुमान ${best.name} में ${best.net / 100} रुपये है। ${gap ? (gap > 0 ? best.name : "पिकअप") + " में " + amount / 100 + " रुपये ज़्यादा" : "दोनों बराबर हैं"}। इसी कटौती पर सबसे अच्छे अनुमान की बराबरी के लिए कम से कम ${target / 100} रुपये प्रति किलो माँगें। खरीदार से ग्रेड और अंतिम भाव की पुष्टि करें।`,
  };
}
