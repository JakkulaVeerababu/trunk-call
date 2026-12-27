import { utterance, rupeeValue } from "./market-turn.ts";
import { evaluateOffer } from "./offer.ts";
import { negotiate, type TradeContext, type TradeInput } from "./negotiation.ts";
import { rupees } from "./market-data.ts";

type Question = "fare" | "bid" | "plan" | "market" | "summary" | "reset" | "invalid";
type Change = { field: keyof TradeInput; value: number };
const amount = (n: number) => rupees(Math.round(n * 100));

// Each template accepts exactly one new assumption. A request for a callback
// belongs to the confirmation flow, even if the same price appears in it.
function intent(words: string): Question | Change | undefined {
  const line = utterance(words).toLowerCase().replace(/[?？।!]$/u, "").replace(/^(?:please |and |तो |మరి )/u, "");
  if (/^(?:reset (?:the )?(?:estimate|numbers|scenario)|original (?:numbers|estimate)|మొదటి లెక్క|అసలు లెక్క|पुराना हिसाब|पहले वाला हिसाब)$/u.test(line)) return "reset";
  if (/^(?:what(?:'s| is) (?:my |the )?plan b|plan b|what if (?:the )?(?:buyer|trader) (?:says no|refuses|backs out)|what(?:'s| is) (?:my |the )?(?:other option|alternative|backup)|ప్లాన్ బి(?: ఏంటి)?|కొనుగోలుదారు ఒప్పుకోకపోతే|మరో మార్గం|ప్లాన్ b|प्लान बी(?: क्या है)?|दूसरा विकल्प(?: क्या है)?|खरीदार मना करे तो)$/u.test(line)) return "plan";
  if (/^(?:how much (?:can|should) i pay (?:for (?:transport|freight)|the (?:truck )?driver)|(?:what(?:'s| is) )?(?:my |the )?(?:maximum|max|highest|break[- ]even) (?:transport(?: cost)?|truck fare|freight|fare)|how (?:much|high) (?:can|could) (?:the )?(?:fare|freight) go|గరిష్ట (?:రవాణా ఖర్చు|కిరాయి|అద్దె)(?: ఎంత)?|కిరాయి ఎంత ఇవ్వొచ్చు|ఎంత కిరాయి ఇవ్వవచ్చు|अधिकतम (?:किराया|भाड़ा)(?: कितना है)?|कितना (?:भाड़ा|किराया) दूँ|कितना किराया दे सकता हूँ)$/u.test(line)) return "fare";
  if (/^(?:what (?:price )?should i (?:ask|quote|tell)(?: (?:the )?(?:buyer|trader))?(?: for)?|(?:my )?(?:minimum )?(?:pickup|buyer) (?:price|rate|bid)|negotiate|కొనుగోలుదారుని ఎంత అడగాలి|ఎంత అడగాలి|పికప్ ధర ఎంత|कितना मांगूँ|खरीदार से कितना माँगूँ|कितना माँगूँ|पिकअप भाव कितना)$/u.test(line)) return "bid";
  if (/^(?:(?:what(?:'s| is) )?(?:my |the )?(?:minimum|lowest|break[- ]even) (?:market|mandi) (?:price|rate)|కనీస (?:మార్కెట్|మండి) ధర(?: ఎంత)?|न्यूनतम मंडी भाव(?: कितना है)?)$/u.test(line)) return "market";
  if (/^(?:repeat (?:the )?(?:estimate|comparison|numbers)|why (?:pickup|travel|this market)|is (?:the trip|it) (?:still )?worth it|should i (?:still )?(?:go|travel)|మళ్ళీ లెక్క చెప్పు|మళ్లీ లెక్క చెప్పు|వెళ్ళాలా|వెళ్లాలా|फिर से हिसाब बताओ|जाना चाहिए|क्या जाना चाहिए)$/u.test(line)) return "summary";

  const stripped = line.replace(/^(?:(?:what |and )?if |suppose |assume |अगर |ఒకవేళ )/u, "")
    .replace(/^(?:the |my )/u, "").replace(/(?: (?:అయితే|అయితే ఏంటి|అనుకో|ఉంటే|చేస్తే|వస్తే|हो तो|है तो|हो|है|तो|aithe|ayithe))$/u, "");
  const match = /[\d,]+(?:\.\d+)?/.exec(stripped);
  if (!match || stripped.includes("#")) return;
  const raw = match[0];
  const key = stripped.replace(raw, "#").replace(/₹\s*#/g, "#")
    .replace(/#\s*(?:rupees|రూపాయలు|रुपये|रुपए)/u, "#")
    .replace(/#\s*(?:%|percent|శాతం|प्रतिशत)/u, "#%")
    .replace(/#\s*(?:kg|kilos?|kilograms?|కిలోలు|కిలోల|కేజీలు|किलो(?:ग्राम)?)/u, "#kg")
    .replace(/#\s*(?:\/\s*kg|per (?:kg|kilo)|a kilo|కిలోకు|प्रति किलो)/u, "#/kg");
  let field: keyof TradeInput | undefined;
  if (/^(?:(?:i (?:have|sell|take|carry|send) |(?:load|quantity|weight) (?:is )?)?(?:only )?#kg(?: only)?|#kg (?:మాత్రమే|ఉన్నాయి|హీ|ही|बेचूँ)|केवल #kg|सिर्फ #kg)$/u.test(key)) field = "quantityKg";
  else if (/^(?:(?:truck |transport )?(?:fare|freight|transport|cost of transport|transport cost|trip cost|truck hire)(?: is| rises to| goes up to| becomes)?|(?:truck )?driver (?:asks(?: for)?|wants|charges)|రవాణా(?: ఖర్చు)?|లారీ (?:కిరాయి|అద్దె)|కిరాయి|అద్దె|ట్రాన్స్‌పోర్ట్|किराया|भाड़ा|ट्रक का किराया|ढुलाई|kiraya) #$/u.test(key)) field = "transport";
  else if (/^(?:(?:pickup|buyer|trader)(?: price| rate| bid)?(?: is| offers| pays| gives| goes up to)?|పికప్(?: ధర)?(?: కిలోకు)?|వ్యాపారి|खरीदार|पिकअप(?: भाव)?) #(?:\/kg)?(?: ఇస్తే| दे| देता है)?$/u.test(key)) field = "pickupPerKg";
  else if (/^(?:(?:market|mandi)(?: price| rate)?(?: is| falls to| rises to| drops to| pays)?|మార్కెట్ ధర|మండి ధర|मंडी भाव|मंडी का भाव) #(?:\/kg)?$/u.test(key)) field = "marketPerKg";
  else if (/^(?:(?:minimum(?: gain)?|target(?: gain)?|threshold|i (?:want|need)(?: at least)?|కనీసం|కనీస లాభం|లక్ష్యం|कम से कम|लक्ष्य)(?: is)? #(?: extra| more| ఎక్కువ| ज्यादा| ज़्यादा)?|# (?:extra|more|ఎక్కువ|ज्यादा|ज़्यादा) (?:కావాలి|चाहिए))$/u.test(key)) field = "minimum";
  else if (/^(?:spoilage(?: is)? #%|#% (?:spoilage|(?:of (?:my |the )?(?:crop|tomatoes|load) )?(?:goes bad|spoils?)|పాడైతే|పాడయితే|నష్టం|खराब|खराब हो जाए)|నష్టం #%|नुकसान #%)$/u.test(key)) field = "spoilagePct";
  else if (/^(?:(?:commission(?: is)?|కమీషన్|కమిషన్|कमीशन) #%|#% (?:commission|కమీషన్|కమిషన్|कमीशन))$/u.test(key)) field = "commissionPct";
  else if (/^(?:(?:pickup |buyer |total )?deductions(?: are)?|కోతలు|कटौती) #$/u.test(key)) field = "deductions";
  if (!field) {
    if (/^(?:what if |if |suppose |assume |अगर |ఒకవేళ )/u.test(line) &&
        /(?:fare|transport|pickup|spoil|commission|buyer|driver|kg|mandi|కిరాయి|కిలో|పికప్|किराया|किलो|मंडी)/u.test(line)) return "invalid";
    return;
  }
  const value = field === "quantityKg" && /^\d+(?:\.\d{1,3})?$/.test(raw) ? Number(raw) : rupeeValue(raw);
  return value === null ? "invalid" : { field, value };
}

const byLanguage = (lang: string) => (en: string, te: string, hi: string) => lang === "te" ? te : lang === "hi" ? hi : en;

/** Exactly one authenticated call or private task-code session owns this state.
 * The alert's destination stays fixed, even when the hypothetical fare makes
 * another market more attractive. Only Plan B ranks the alternatives. */
export class Negotiator {
  private context?: TradeContext;
  private changes: Partial<TradeInput> = {};

  open(context?: TradeContext) {
    this.context = context;
    this.changes = {};
  }

  reply(words: string, lang: string, now = Date.now()): string | null {
    const action = intent(words);
    if (!action) return null;
    // A handset can report its previous voice after a language switch. Use
    // the local script only after a complete template matched.
    const say = byLanguage(/[అ-హ]/u.test(words) ? "te" : /[अ-ह]/u.test(words) ? "hi" : lang);
    const stale = say("Compare today's markets again and confirm a pickup offer first.",
      "ఈ రోజు మార్కెట్లను మళ్లీ పోల్చి పికప్ ధరను నిర్ధారించండి.",
      "आज की मंडियों की दोबारा तुलना करें और पिकअप का भाव पक्का करें।");
    if (!this.context) return stale;
    const { book, pickup, target, minimum } = this.context;
    const checked = evaluateOffer(book, pickup, now);
    if (!checked) return stale;
    const selected = book.offers.find(o => o.market.name === (target ?? checked.best.name));
    if (!selected) return stale;
    const market = selected.market.name;
    const updates = action === "reset" ? {} : typeof action === "object" ? { ...this.changes, [action.field]: action.value } : this.changes;
    const input: TradeInput = {
      quantityKg: book.request.quantityKg, marketPerKg: selected.modal / 10000,
      transport: selected.market.transport, commissionPct: selected.market.commissionPct,
      spoilagePct: selected.market.spoilagePct ?? 0, pickupPerKg: pickup.perKg, deductions: pickup.deductions,
      minimum, ...updates,
    };
    const result = negotiate(input);
    if (!result || action === "invalid") return say("I couldn't use that. Try one figure, like fare 1500, or 300 kg. Nothing changed.",
      "లెక్క మారలేదు. ఒకే సంఖ్య చెప్పండి. ఉదాహరణకు కిరాయి 1500 లేదా 300 కిలోలు.",
      "हिसाब नहीं बदला। एक ही रकम बोलें, जैसे किराया 1500 या 300 किलो।");
    this.changes = updates;
    const { quantityKg, pickupPerKg, transport } = input;
    const { marketNet, pickupNet, gain, maximumFare, breakEvenFare, minimumMarketPerKg, minimumPickupPerKg } = result;
    const goal = amount(input.minimum);
    const prefix = Object.keys(updates).length ? say("What-if only. ", "ఊహా లెక్క మాత్రమే. ", "सिर्फ अनुमान। ") : say("Estimate. ", "అంచనా. ", "अनुमान। ");
    if (action === "fare") {
      if (breakEvenFare === null) return prefix + say(market + " trails pickup even with free transport.",
        "ఉచిత రవాణాతో కూడా " + market + " కంటే పికప్ ఎక్కువ.", "मुफ़्त ढुलाई पर भी " + market + " से पिकअप बेहतर है।");
      const limit = amount(breakEvenFare);
      return prefix + say(market + " matches pickup at a total fare of " + limit + ". ",
        market + "లో పికప్‌తో సమానంగా రావాలంటే మొత్తం కిరాయి " + limit + ". ",
        market + " का कुल किराया " + limit + " हो तो पिकअप के बराबर मिलेगा। ") +
        (input.minimum === 0 ? "" : maximumFare === null ? say("Even a free ride misses your extra " + goal + ".",
          "ఉచిత రవాణాతో కూడా అదనంగా " + goal + " రాదు.", "मुफ़्त ढुलाई पर भी अतिरिक्त " + goal + " नहीं मिलेंगे।") :
        say("For " + goal + " extra, pay at most " + amount(maximumFare) + ".",
          goal + " ఎక్కువ రావాలంటే గరిష్ట కిరాయి " + amount(maximumFare) + ".",
          goal + " अधिक के लिए ज़्यादा से ज़्यादा " + amount(maximumFare) + " दें।"));
    }
    if (action === "bid") {
      const bid = amount(minimumPickupPerKg), fee = amount(input.deductions ?? 0);
      return prefix + say("To match " + market + ", ask the buyer for at least " + bid + " per kg with total deductions of " + fee + ". Confirm before selling.",
        market + "తో సమానంగా రావాలంటే మొత్తం కోతలు " + fee + "తో కిలోకు కనీసం " + bid + " అడగండి. అమ్మే ముందు నిర్ధారించండి.",
        market + " के बराबर पाने के लिए कुल " + fee + " कटौती पर कम से कम " + bid + " प्रति किलो माँगें। पहले पुष्टि करें।");
    }
    if (action === "market") {
      if (minimumMarketPerKg === null) return prefix + say("No market bid in range meets the goal.", "ఈ లెక్కలో లక్ష్యం చేరలేరు.", "इस हिसाब में लक्ष्य नहीं मिल सकता।");
      const bid = amount(minimumMarketPerKg);
      return prefix + say("For " + goal + " over pickup, " + market + " needs at least " + bid + " per kg.",
        "పికప్ కంటే " + goal + " అదనంగా రావాలంటే " + market + "లో కిలోకు కనీసం " + bid + " కావాలి.",
        "पिकअप से " + goal + " अधिक के लिए " + market + " में कम से कम " + bid + " प्रति किलो चाहिए।");
    }
    if (action === "plan") {
      const other = book.offers.filter(o => o !== selected).map(o => ({
        name: o.market.name, value: negotiate({ ...input, marketPerKg: o.modal / 10000, transport: o.market.transport,
          commissionPct: o.market.commissionPct, spoilagePct: o.market.spoilagePct ?? 0 }),
      })).sort((a,b) => (b.value?.marketNet ?? -Infinity) - (a.value?.marketNet ?? -Infinity))[0];
      if (!other?.value) return stale;
      const fallback = other.name + " " + amount(other.value.marketNet);
      return prefix + say("If pickup falls through, compare net amounts. " + market + " " + amount(marketNet) + ", " + fallback + ". Recheck prices and costs before leaving.",
        "పికప్ కుదరకపోతే నికర ఆదాయం చూడండి. " + market + " " + amount(marketNet) + ", " + fallback + ". వెళ్లే ముందు ధరలు, ఖర్చులు మళ్లీ చూడండి.",
        "पिकअप न मिले तो शुद्ध रकम देखें। " + market + " " + amount(marketNet) + ", " + fallback + "। निकलने से पहले भाव और खर्च फिर जाँचें।");
    }
    const net = amount(marketNet), local = amount(pickupNet), gap = amount(Math.abs(gain));
    const resultLine = gain < 0 ? say("Pickup leads by ", "పికప్ ఎక్కువ ", "पिकअप आगे ") + gap :
      gain === 0 ? say("Equal", "సమానం", "बराबर") : market + say(" leads by ", " ఎక్కువ ", " आगे ") + gap;
    const shortfall = input.minimum > 0 && gain < input.minimum ? say(". Short of target by ", ". లక్ష్యానికి తక్కువ ", "। लक्ष्य से कम ") + amount(input.minimum - gain) : "";
    return prefix + quantityKg + say(" kg, fare ", " కిలోలు, కిరాయి ", " किलो, किराया ") + amount(transport) +
      ". " + market + " " + net + say(", pickup at ", ", పికప్ ", ", पिकअप ") + amount(pickupPerKg) + "/kg " + local +
      ". " + resultLine + shortfall + ".";
  }
}
