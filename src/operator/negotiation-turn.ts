import { isoDay } from "../when.ts";
import { rupees } from "./market-data.ts";
import { correctedAssumption, rupeeValue, utterance } from "./market-turn.ts";
import { current, proceeds, type QuoteBook } from "./markets.ts";
import { marketOptions, negotiate, type TradeContext, type TradeInput } from "./negotiation.ts";
import { evaluateOffer } from "./offer.ts";

type Question =
  | "fare"
  | "bid"
  | "plan"
  | "truck"
  | "buyer"
  | "both"
  | "unclear"
  | "market"
  | "summary"
  | "reset"
  | "invalid"
  | "driverScript"
  | "buyerScript"
  | "numbers";
type Change = { field: keyof TradeInput; value: number; previous?: number };
const amount = (n: number) => rupees(Math.round(n * 100));

// Availability questions apply to this answer only. "The truck didn't come"
// rules out travel, whereas "the buyer backed out" rules out farm pickup.
function fallback(line: string): Question | undefined {
  const subject = line
    .replace(/^(?:what (?:happens )?if |if |suppose |अगर |ఒకవేళ )/u, "")
    .replace(/(?:,? (?:what(?:'s| is) (?:my )?plan b|what (?:should|can) i do|what then|तो|అప్పుడు|ఏం చేయాలి|ఏంటి))$/u, "");
  if (
    /^(?:both (?:(?:fall|fell) through|fail(?:ed)?|cancel(?:led)?)|no (?:truck or buyer|buyer or truck)|neither (?:the )?(?:truck nor (?:the )?buyer|buyer nor (?:the )?truck) (?:comes|arrives|shows up)|రెండూ కుదరకపోతే|రెండూ రాకపోతే|दोनों न आएं|दोनों नहीं आए)$/u.test(
      subject,
    )
  )
    return "both";
  if (
    /^(?:(?:the |my )?(?:truck|transport|lorry|driver|truck driver) (?:is (?:unavailable|cancelled|canceled)|doesn['’]?t (?:come|show up|arrive)|won['’]?t come|never (?:comes|arrives)|fails|breaks down|backs out|cancels|cancelled|didn['’]?t come|falls through)|no (?:truck|transport|driver)(?: available)?|(?:లారీ|బండి|ట్రక్|డ్రైవర్|truck|lorry) (?:రాకపోతే|రాలేదు|దొరకకపోతే|లేకపోతే|రాకుంటే|క్యాన్సిల్ అయితే|raakapothe|rakapothe)|(?:ट्रक|गाड़ी|ड्राइवर|truck) (?:न आए|न आये|नहीं आया|नहीं आए|नहीं मिली|ना आए|न मिले|नहीं मिले|न आए तो क्या करूँ|nahi aaye))$/u.test(
      subject,
    )
  )
    return "truck";
  if (
    /^(?:(?:the |my )?(?:buyer|trader|pickup|pickup buyer) (?:says no|refuses|backs out|cancels|cancelled|is unavailable|doesn['’]?t (?:come|show up)|won['’]?t come|won['’]?t buy|falls through|fails)|no (?:pickup|buyer)(?: available)?|(?:కొనుగోలుదారు|వ్యాపారి|పికప్|buyer|pickup) (?:ఒప్పుకోకపోతే|కుదరకపోతే|రాకపోతే|రాలేదు|వద్దంటే|తీసుకోకపోతే|క్యాన్సిల్ అయితే|oppukokapothe)|(?:खरीदार|व्यापारी|पिकअप|buyer|pickup) (?:मना करे|मना कर दे|मुकर जाए|न आए|नहीं आया|नहीं मिले|mana kare))$/u.test(
      subject,
    )
  )
    return "buyer";
  if (
    /^(?:(?:it|they|that) (?:falls? through|fails?|cancel(?:s|led)?|doesn['’]?t come)|cancelled|రాకపోతే|కుదరకపోతే|नहीं आया|मना कर दे)$/u.test(
      subject,
    )
  )
    return "unclear";
  if (
    /^(?:what(?:'s| is) (?:my |the )?plan b|plan b|what(?:'s| is) (?:my |the )?(?:other option|alternative|backup|best option)|compare all options|ప్లాన్ బి(?: ఏంటి)?|మరో మార్గం|ప్లాన్ b|प्लान बी(?: क्या है)?|दूसरा विकल्प(?: क्या है)?)$/u.test(
      line,
    )
  )
    return "plan";
}

const clean = (words: string) =>
  utterance(words)
    .toLowerCase()
    .replace(/[?？।!]$/u, "")
    .replace(/^(?:please |and |तो |మరి )/u, "");
const numbersOnly = (line: string) =>
  /^(?:(?:just|only) (?:the )?(?:numbers|figures|amounts)|(?:repeat|say|read) (?:the )?(?:numbers|figures|amounts)(?: again)? slowly|numbers only|(?:అంకెలు|లెక్కలు|సంఖ్యలు|మొత్తాలు|నంబర్లు) మాత్రమే(?: చెప్పు| చెప్పండి)?|(?:లెక్క|లెక్కలు|అంకెలు|నంబర్లు|సంఖ్యలు|మొత్తాలు) (?:మళ్లీ |మళ్ళీ )?(?:నెమ్మదిగా|మెల్లగా) (?:చెప్పు|చెప్పండి)|(?:सिर्फ़|सिर्फ|केवल) (?:आँकड़े|आंकड़े|हिसाब|नंबर|रकम)(?: बताओ| बोलो)?|(?:हिसाब|आँकड़े|आंकड़े|नंबर|रकम) (?:फिर से )?(?:धीरे|धीरे से|धीरे धीरे) (?:बोलो|बताओ|बताइए|बोलिए))$/u.test(
    line,
  );

// Each template accepts exactly one new assumption. A request for a callback
// belongs to the confirmation flow, even if the same price appears in it.
function intent(words: string): Question | Change | undefined {
  const line = clean(words);
  if (numbersOnly(line)) return "numbers";
  if (
    /^(?:reset (?:the )?(?:estimate|numbers|scenario)|original (?:numbers|estimate)|మొదటి లెక్క|అసలు లెక్క|पुराना हिसाब|पहले वाला हिसाब)$/u.test(
      line,
    )
  )
    return "reset";
  const alternative = fallback(line);
  if (alternative) return alternative;
  if (
    /^(?:(?:give me (?:a |the )?|practice (?:a |the )?)?(?:buyer|pickup) (?:script|negotiation|line)|help me negotiate(?: with (?:the )?buyer)?|what (?:do|should|can) i say to (?:the |my )?(?:buyer|trader)|prepare me to negotiate|(?:వ్యాపారితో|వ్యాపారికి|కొనుగోలుదారుకు|buyer కి) ఏం (?:చెప్పాలి|అనాలి)|(?:खरीदार|व्यापारी|buyer) (?:को|से) क्या (?:कहूँ|बोलूँ|बोलूं|कहूं))$/u.test(
      line,
    )
  )
    return "buyerScript";
  if (
    /^(?:(?:driver|truck|transport) (?:script|negotiation|line)|help me negotiate with (?:the )?(?:truck )?driver|what (?:do|should|can) i (?:say to|tell|offer) (?:the |my )?(?:truck )?driver|(?:డ్రైవర్ ?(?:కి|కు)|డ్రైవరుకు|driver కి) ఏం (?:చెప్పాలి|అనాలి)|(?:ड्राइवर|driver) (?:को|से) क्या (?:कहूँ|बोलूँ|बोलूं|कहूं))$/u.test(
      line,
    )
  )
    return "driverScript";
  if (
    /^(?:how much (?:can|should) i pay (?:for (?:transport|freight)|the (?:truck )?driver)|(?:what(?:'s| is) )?(?:my |the )?(?:maximum|max|highest|break[- ]even) (?:transport(?: cost)?|truck fare|freight|fare)|how (?:much|high) (?:can|could) (?:the )?(?:fare|freight) go|గరిష్ట (?:రవాణా ఖర్చు|కిరాయి|అద్దె)(?: ఎంత)?|కిరాయి ఎంత ఇవ్వొచ్చు|ఎంత కిరాయి ఇవ్వవచ్చు|अधिकतम (?:किराया|भाड़ा)(?: कितना है)?|कितना (?:भाड़ा|किराया) दूँ|कितना किराया दे सकता हूँ)$/u.test(
      line,
    )
  )
    return "fare";
  if (
    /^(?:what (?:price )?should i (?:ask|quote|tell)(?: (?:the )?(?:buyer|trader))?(?: for)?|(?:my )?(?:minimum )?(?:pickup|buyer) (?:price|rate|bid)|negotiate|కొనుగోలుదారుని ఎంత అడగాలి|ఎంత అడగాలి|పికప్ ధర ఎంత|कितना मांगूँ|खरीदार से कितना माँगूँ|कितना माँगूँ|पिकअप भाव कितना)$/u.test(
      line,
    )
  )
    return "bid";
  if (
    /^(?:(?:what(?:'s| is) )?(?:my |the )?(?:minimum|lowest|break[- ]even) (?:market|mandi) (?:price|rate)|కనీస (?:మార్కెట్|మండి) ధర(?: ఎంత)?|न्यूनतम मंडी भाव(?: कितना है)?)$/u.test(
      line,
    )
  )
    return "market";
  if (
    /^(?:repeat (?:the )?(?:estimate|comparison|numbers)|why (?:pickup|travel|this market)|is (?:the trip|it) (?:still )?worth it|should i (?:still )?(?:go|travel)|మళ్ళీ లెక్క చెప్పు|మళ్లీ లెక్క చెప్పు|వెళ్ళాలా|వెళ్లాలా|फिर से हिसाब बताओ|जाना चाहिए|क्या जाना चाहिए)$/u.test(
      line,
    )
  )
    return "summary";

  const corrected = correctedAssumption(line.replace(/^(?:(?:what |and )?if |suppose |assume |अगर |ఒకవేళ )/u, ""));
  const stripped = corrected.text
    .replace(/(?: (?:అయితే|అయితే ఏంటి|ఉంటే|చేస్తే|వస్తే|हो तो|है तो|हो|है|तो|aithe|ayithe))$/u, "")
    .replace(/^(?:ట్రక్|truck|లారీ|lorry|ट्रक|गाड़ी) (?:కి |का )?(?:కిరాయి|కిరాయి ఖర్చు|కిరాయ్|రేటు|భాడా|किराया|भाड़ा|kiraya) /u, "fare ")
    .replace(
      /^(?:రవాణా ఛార్జీ|రవాణా ఖర్చు|కిరాయి|కిరాయ్|అద్దె|ట్రాన్స్‌పోర్ట్ ఖర్చు|transport cost|किराया|भाड़ा|ढुलाई|किराया अब|kirayi|kiraayi|kiraya) /u,
      "fare ",
    )
    .replace(
      /^(?:కొనుగోలుదారు|పికప్|వ్యాపారి|పికప్ ధర|buyer|pickup|खरीदार|पिकअप|पिकअप रेट) (?:కిలోకి |కిలోకు |kg[- ]?(?:కు|కి) |ప్రతి కిలోకి |ప్రతి కిలోకు |प्रति किलो |rate )/u,
      "pickup ",
    )
    .replace(
      /^(?:మార్కెట్|మండి|మండీ|మార్కెట్ ధర|market|mandi|मंडी) (?:కిలోకు |కిలోకి |kg[- ]?(?:కు|కి) |ధర |రేటు |rate |भाव |रेट )/u,
      "market ",
    )
    .replace(/^(?:లోడ్|लोड|వెయిట్|బరువు|वजन|load|weight|quantity) (?:ని |ను |को )?/u, "load ")
    .replace(/^(?:ड्राइवर|డ్రైవర్|driver) /u, "driver ");
  const match = /\d[\d,]*(?:\.\d+)?/.exec(stripped);
  if (!match || stripped.includes("#")) return;
  const raw = match[0];
  const key = stripped
    .replace(raw, "#")
    .replace(/₹\s*#/g, "#")
    .replace(/#\s*(?:rupees|రూపాయలు|रुपये|रुपए|rupayalu|rupaye)/u, "#")
    .replace(/#\s*(?:%|percent|శాతం|प्रतिशत)/u, "#%")
    .replace(/#\s*(?:kgs?|kilograms?|kilos?|kilolu|కిలోలు|కిలోల|కేజీలు|किलो(?:ग्राम)?)/u, "#kg")
    .replace(/#\s*(?:\/\s*kg|per (?:kg|kilo)|a kilo|కిలోకు|प्रति किलो)/u, "#/kg");
  let field: keyof TradeInput | undefined;
  if (
    /^(?:(?:i (?:have|sell|take|carry|send) |(?:load|quantity|weight) (?:is )?)?(?:only )?#kg(?: only| మాత్రమే| ही| ఉన్నాయి| बेचूँ| matrame)?|(?:केवल|सिर्फ|కేవలం|నా దగ్గర|मेरे पास) #kg(?: మాత్రమే| ही)?)$/u.test(
      key,
    )
  )
    field = "quantityKg";
  else if (
    /^(?:(?:truck |transport )?(?:fare|freight|transport|cost of transport|transport cost|trip cost|truck hire)(?: is| rises to| goes up to| becomes| ఇప్పుడు| अब)?|(?:truck )?driver (?:asks(?: for)?|wants|charges)|రవాణా|లారీ అద్దె|ట్రాన్స్‌పోర్ట్) #$/u.test(
      key,
    ) ||
    /^driver # (?:అడిగితే|అడుగుతున్నాడు|అడుగుతున్నారు|मांगे|माँगे|मांग रहा है|माँग रहा है)$/u.test(key)
  )
    field = "transport";
  else if (
    /^(?:(?:pickup|buyer|trader)(?: price| rate| bid)?(?: is| offers| pays| gives| goes up to)?|పికప్(?: ధర)?(?: కిలోకు)?|వ్యాపారి|खरीदार|पिकअप(?: भाव)?) #(?:\/kg)?(?: ఇస్తే| दे| देता है)?$/u.test(
      key,
    )
  )
    field = "pickupPerKg";
  else if (
    /^(?:(?:market|mandi)(?: price| rate)?(?: is| falls to| rises to| drops to| pays)?|మార్కెట్ ధర|మండి ధర|मंडी भाव|मंडी का भाव) #(?:\/kg)?$/u.test(
      key,
    )
  )
    field = "marketPerKg";
  else if (
    /^(?:(?:minimum(?: gain)?|target(?: gain)?|threshold|i (?:want|need)(?: at least)?|కనీసం|కనీస లాభం|లక్ష్యం|कम से कम|लक्ष्य)(?: is)? #(?: extra| more| ఎక్కువ| ज्यादा| ज़्यादा)?|# (?:extra|more|ఎక్కువ|ज्यादा|ज़्यादा) (?:కావాలి|चाहिए))$/u.test(
      key,
    )
  )
    field = "minimum";
  else if (
    /^(?:spoilage(?: is)? #%|#% (?:spoilage|(?:of (?:my |the )?(?:crop|tomatoes|load) )?(?:goes bad|spoils?)|పాడైతే|పాడయితే|నష్టం|खराब|खराब हो जाए)|నష్టం #%|नुकसान #%)$/u.test(
      key,
    )
  )
    field = "spoilagePct";
  else if (/^(?:(?:commission(?: is)?|కమీషన్|కమిషన్|कमीशन) #%|#% (?:commission|కమీషన్|కమిషన్|कमीशन))$/u.test(key))
    field = "commissionPct";
  else if (/^(?:(?:pickup |buyer |total )?deductions(?: are)?|కోతలు|कटौती) #$/u.test(key)) field = "deductions";
  if (!field) {
    if (
      /^(?:what if |if |suppose |assume |अगर |ఒకవేళ |actually |correction|no, |లేదు|కాదు|नहीं|fare |కిరాయి |किराया )/u.test(
        line,
      ) &&
      /(?:fare|transport|pickup|spoil|commission|buyer|driver|kg|mandi|కిరాయి|కిలో|పికప్|किराया|किलो|मंडी)/u.test(line)
    )
      return "invalid";
    return;
  }
  const value = field === "quantityKg" && /^\d+(?:\.\d{1,3})?$/.test(raw) ? Number(raw) : rupeeValue(raw);
  if (corrected.previous !== undefined) {
    const previous = rupeeValue(corrected.previous);
    return previous === null || value === null ? "invalid" : { field, value, previous };
  }
  return value === null ? "invalid" : { field, value };
}

const byLanguage = (lang: string) => (en: string, te: string, hi: string) =>
  lang === "te" ? te : lang === "hi" ? hi : en;
const forCaller = (words: string, lang: string) =>
  byLanguage(/[అ-హ]/u.test(words) ? "te" : /[अ-ह]/u.test(words) ? "hi" : lang);

/** The pickup scenario, if present, has priority. Without a confirmed buyer,
 * repeat only the dated net amounts from this call's original evidence. */
export function comparisonNumbers(words: string, lang: string, book?: QuoteBook, now = Date.now()): string | null {
  if (!numbersOnly(clean(words))) return null;
  const say = forCaller(words, lang);
  if (!book)
    return say(
      "Compare two markets first. I have no prices to repeat.",
      "ముందు రెండు మార్కెట్ల ధరలు పోల్చండి. చెప్పడానికి ధరలు లేవు.",
      "पहले दो मंडियों के भाव मिलाएँ। अभी मेरे पास बताने के लिए भाव नहीं हैं।",
    );
  if (!current(book, now) || book.offers[0]!.date !== isoDay(now))
    return say(
      "I need fresh prices from today. Please compare the markets again.",
      "ఈ రోజు తాజా ధరలు కావాలి. మార్కెట్లను మళ్లీ పోల్చండి.",
      "आज के ताज़ा भाव चाहिए। मंडियों की फिर से तुलना करें।",
    );
  const { quantityKg } = book.request;
  const stop = say(". ", ". ", "। ");
  const nets = book.offers
    .map((o) => ({
      name: o.market.name,
      paise: proceeds(o.modal, quantityKg, o.market).net,
    }))
    .sort((a, b) => b.paise - a.paise);
  return (
    [
      quantityKg + say(" kg", " కిలోలు", " किलो"),
      ...nets.map(
        (n) =>
          n.name +
          (n.paise < 0 ? say(" loss ", " నష్టం ", " नुकसान ") : say(" estimated net ", " నికర అంచనా ", " शुद्ध अनुमान ")) +
          rupees(Math.abs(n.paise)),
      ),
    ].join(stop) + stop.trim()
  );
}

/** Exactly one authenticated call or private task-code session owns this state.
 * The alert's destination stays fixed, even when the hypothetical fare makes
 * another market more attractive. Only Plan B ranks the alternatives. */
export class Negotiator {
  private context?: TradeContext;
  private changes: Partial<TradeInput> = {};
  private clarifying = false;

  open(context?: TradeContext) {
    this.context = context;
    this.changes = {};
    this.clarifying = false;
  }

  reply(words: string, lang: string, now = Date.now()): string | null {
    let action = intent(words);
    if (this.clarifying && !action) {
      const subject = utterance(words)
        .toLowerCase()
        .replace(/^(?:the |my )/u, "");
      if (/^(?:buyer|pickup|trader|కొనుగోలుదారు|వ్యాపారి|పికప్|खरीदार|व्यापारी|पिकअप)$/u.test(subject)) action = "buyer";
      if (/^(?:truck|transport|driver|lorry|లారీ|ట్రక్|డ్రైవర్|ट्रक|ड्राइवर|गाड़ी)$/u.test(subject)) action = "truck";
      if (/^(?:both|both of them|రెండూ|दोनों)$/u.test(subject)) action = "both";
    }
    this.clarifying = false;
    if (!action) return null;
    if (action === "numbers" && !this.context) return null;
    // A handset can report its previous voice after a language switch. Use
    // the local script only after a complete template matched.
    const say = forCaller(words, lang);
    const stale = say(
      "Compare today's markets again and confirm a pickup offer first.",
      "ఈ రోజు మార్కెట్లను మళ్లీ పోల్చి పికప్ ధరను నిర్ధారించండి.",
      "आज की मंडियों की दोबारा तुलना करें और पिकअप का भाव पक्का करें।",
    );
    if (!this.context) return stale;
    const { book, pickup, target, minimum } = this.context;
    const checked = evaluateOffer(book, pickup, now);
    if (!checked) return stale;
    const selected = book.offers.find((o) => o.market.name === (target ?? checked.best.name));
    if (!selected) return stale;
    const market = selected.market.name;
    const updates = action === "reset" ? {} : { ...this.changes };
    const input: TradeInput = {
      quantityKg: book.request.quantityKg,
      marketPerKg: selected.modal / 10000,
      transport: selected.market.transport,
      commissionPct: selected.market.commissionPct,
      spoilagePct: selected.market.spoilagePct ?? 0,
      pickupPerKg: pickup.perKg,
      deductions: pickup.deductions,
      minimum,
      ...updates,
    };
    if (typeof action === "object") {
      if (action.previous !== undefined && action.previous !== input[action.field])
        return say(
          "That first number doesn't match the current estimate. Say just the new value and its label. Nothing changed.",
          "మొదటి సంఖ్య ఇప్పటి లెక్కతో సరిపోలలేదు. ఏది మార్చాలో, కొత్త విలువ ఎంతో చెప్పండి. లెక్క మారలేదు.",
          "पहला अंक इस हिसाब से मेल नहीं खाता। क्या बदलना है और नई रकम बताइए। हिसाब नहीं बदला।",
        );
      updates[action.field] = input[action.field] = action.value;
    }
    const result = negotiate(input);
    if (!result || action === "invalid")
      return say(
        "I couldn't use that. Try one figure, like fare 1500, or 300 kg. Nothing changed.",
        "లెక్క మారలేదు. ఒకే సంఖ్య చెప్పండి. ఉదాహరణకు కిరాయి 1500 లేదా 300 కిలోలు.",
        "हिसाब नहीं बदला। एक ही रकम बोलें, जैसे किराया 1500 या 300 किलो।",
      );
    this.changes = updates;
    const { quantityKg, pickupPerKg, transport } = input;
    const { marketNet, pickupNet, gain, maximumFare, breakEvenFare, minimumMarketPerKg } = result;
    const goal = amount(input.minimum);
    const prefix = Object.keys(updates).length
      ? say("What-if only. ", "ఊహా లెక్క మాత్రమే. ", "सिर्फ अनुमान। ")
      : say("Estimate. ", "అంచనా. ", "अनुमान। ");
    this.clarifying = action === "unclear";
    if (action === "unclear")
      return say(
        "Did the buyer back out, did the truck cancel, or did both fall through?",
        "వ్యాపారి వద్దన్నారా, లారీ రాలేదా, లేక రెండూ కుదరలేదా?",
        "खरीदार ने मना किया, ट्रक नहीं आया या दोनों नहीं आए?",
      );
    if (action === "both")
      return say(
        "Neither option is confirmed. Get a new buyer offer or a new fare before deciding.",
        "రెండూ కుదరలేదు. నిర్ణయానికి ముందు కొత్త పికప్ ధర లేదా కిరాయి తెలుసుకోండి.",
        "दोनों विकल्प उपलब्ध नहीं हैं। पहले नया पिकअप भाव या नया किराया पता करें।",
      );
    if (action === "truck")
      return (
        prefix +
        say(
          "Without a truck, confirm farm pickup at " +
            amount(pickupPerKg) +
            " per kg. Net " +
            amount(pickupNet) +
            ". Recheck the fare before considering a trip.",
          "లారీ లేకపోతే కిలోకు " +
            amount(pickupPerKg) +
            " చొప్పున పికప్ ఖరారు చేసుకోండి. నికరంగా " +
            amount(pickupNet) +
            ". వెళ్లే ముందు కొత్త కిరాయి తెలుసుకోండి.",
          "ट्रक न मिले तो खेत से " +
            amount(pickupPerKg) +
            " प्रति किलो पिकअप की पुष्टि करें। शुद्ध रकम " +
            amount(pickupNet) +
            "। जाने से पहले नया किराया पता करें।",
        )
      );
    if (action === "driverScript") {
      if (maximumFare === null)
        return (
          prefix +
          say(
            "Even free transport to " +
              market +
              " misses your target. Check a new market price before negotiating a fare.",
            market + "కు ఉచిత రవాణాతో కూడా లక్ష్యం చేరదు. కిరాయి మాట్లాడే ముందు ధర మళ్లీ అడగండి.",
            market + " तक मुफ़्त ढुलाई से भी लक्ष्य नहीं मिलेगा। किराया तय करने से पहले मंडी भाव फिर पूछें।",
          )
        );
      const offer = amount(Math.min(transport, maximumFare));
      return (
        prefix +
        say(
          "Try saying, “Can you take all " +
            quantityKg +
            " kg to " +
            market +
            " for " +
            offer +
            " total, including loading and tolls?” Confirm extra charges first.",
          "ఇలా అడగండి. “మొత్తం " +
            quantityKg +
            " కిలోలు " +
            market +
            "కు లోడింగ్, టోల్ కలిపి " +
            offer +
            "కి తీసుకెళ్తారా?” అదనపు ఖర్చులు ముందే అడగండి.",
          "ऐसे पूछें। “क्या आप पूरे " +
            quantityKg +
            " किलो " +
            market +
            " तक लदाई और टोल समेत कुल " +
            offer +
            " में ले जाएँगे?” पहले अतिरिक्त खर्च पूछें।",
        )
      );
    }
    if (action === "fare") {
      if (breakEvenFare === null)
        return (
          prefix +
          say(
            market + " trails pickup even with free transport.",
            "ఉచిత రవాణాతో కూడా " + market + " కంటే పికప్ ఎక్కువ.",
            "मुफ़्त ढुलाई पर भी " + market + " से पिकअप बेहतर है।",
          )
        );
      const limit = amount(breakEvenFare);
      return (
        prefix +
        say(
          market + " matches pickup at a total fare of " + limit + ". ",
          market + "లో పికప్‌తో సమానంగా రావాలంటే మొత్తం కిరాయి " + limit + ". ",
          market + " का कुल किराया " + limit + " हो तो पिकअप के बराबर मिलेगा। ",
        ) +
        (input.minimum === 0
          ? ""
          : maximumFare === null
            ? say(
                "Even a free ride misses your extra " + goal + ".",
                "ఉచిత రవాణాతో కూడా అదనంగా " + goal + " రాదు.",
                "मुफ़्त ढुलाई पर भी अतिरिक्त " + goal + " नहीं मिलेंगे।",
              )
            : say(
                "For " + goal + " extra, pay at most " + amount(maximumFare) + ".",
                goal + " ఎక్కువ రావాలంటే గరిష్ట కిరాయి " + amount(maximumFare) + ".",
                goal + " अधिक के लिए ज़्यादा से ज़्यादा " + amount(maximumFare) + " दें।",
              ))
      );
    }
    if (action === "bid" || action === "buyerScript") {
      const best = marketOptions(book, market, input)?.[0];
      if (!best) return stale;
      // A mathematical break-even below the buyer's offer is never a quote
      // to take to the buyer. Keep the higher of the confirmed and sample bids.
      const ask = Math.max(pickup.perKg, pickupPerKg, best.minimumPickupPerKg);
      if (ask > 1_000_000)
        return (
          prefix +
          say(
            "No pickup price in range matches the market. Check the load and charges.",
            "ఈ పరిమితిలో పికప్ ధర సరిపోదు. బరువు, కోతలు సరిచూడండి.",
            "सीमा के अंदर कोई पिकअप भाव काफ़ी नहीं है। वज़न और कटौती जाँचें।",
          )
        );
      const bid = amount(ask),
        fee = amount(input.deductions ?? 0);
      const loss =
        best.marketNet < 0
          ? say(
              "Even the best market trip loses " + amount(-best.marketNet) + ". ",
              "ఉత్తమ మార్కెట్‌కు వెళ్లినా నష్టం " + amount(-best.marketNet) + ". ",
              "सबसे अच्छी मंडी के सफ़र में भी " + amount(-best.marketNet) + " का नुकसान है। ",
            )
          : "";
      if (action === "buyerScript")
        return (
          prefix +
          loss +
          say(
            "Try saying, “Can you collect all " +
              quantityKg +
              " kg of " +
              book.request.item +
              ", grade " +
              checked.grade +
              ", at " +
              bid +
              " per kg with total deductions of " +
              fee +
              "? When will you pay?”",
            "ఇలా అడగండి. “మొత్తం " +
              quantityKg +
              " కిలోల " +
              book.request.item +
              ", గ్రేడ్ " +
              checked.grade +
              ", కిలోకు " +
              bid +
              " చొప్పున తీసుకుంటారా? మొత్తం కోతలు " +
              fee +
              " కదా? డబ్బు ఎప్పుడు ఇస్తారు?”",
            "ऐसे पूछें। “पूरे " +
              quantityKg +
              " किलो " +
              book.request.item +
              ", ग्रेड " +
              checked.grade +
              ", क्या आप " +
              bid +
              " प्रति किलो में उठा लेंगे? कुल कटौती " +
              fee +
              " ही होगी? भुगतान कब होगा?”",
          )
        );
      const edge = amount(Math.abs(best.gain));
      const lead =
        best.gain === 0
          ? say("Pickup ties the best market. ", "పికప్, ఉత్తమ మార్కెట్ సమానం. ", "पिकअप और सबसे अच्छी मंडी बराबर हैं। ")
          : best.gain < 0
            ? say("Pickup leads by " + edge + ". ", "పికప్‌లో " + edge + " ఎక్కువ. ", "पिकअप में " + edge + " ज़्यादा हैं। ")
            : say(
                best.name + " leads by " + edge + ". ",
                best.name + "లో " + edge + " ఎక్కువ. ",
                best.name + " में " + edge + " ज़्यादा हैं। ",
              );
      return (
        prefix +
        loss +
        lead +
        say(
          "Ask for at least " + bid + " per kg with total deductions of " + fee + ". Confirm before selling.",
          "మొత్తం కోతలు " + fee + "తో కిలోకు కనీసం " + bid + " అడగండి. అమ్మే ముందు నిర్ధారించండి.",
          "कुल " + fee + " कटौती पर कम से कम " + bid + " प्रति किलो माँगें। पहले पुष्टि करें।",
        )
      );
    }
    if (action === "market") {
      if (minimumMarketPerKg === null)
        return (
          prefix + say("No market bid in range meets the goal.", "ఈ లెక్కలో లక్ష్యం చేరలేరు.", "इस हिसाब में लक्ष्य नहीं मिल सकता।")
        );
      const bid = amount(minimumMarketPerKg);
      return (
        prefix +
        say(
          "For " + goal + " over pickup, " + market + " needs at least " + bid + " per kg.",
          "పికప్ కంటే " + goal + " అదనంగా రావాలంటే " + market + "లో కిలోకు కనీసం " + bid + " కావాలి.",
          "पिकअप से " + goal + " अधिक के लिए " + market + " में कम से कम " + bid + " प्रति किलो चाहिए।",
        )
      );
    }
    if (action === "plan" || action === "buyer") {
      const markets = marketOptions(book, market, input);
      if (!markets?.[0] || !markets[1]) return stale;
      const pickupLabel = say("Pickup", "పికప్", "पिकअप");
      // No failed option can win the ranking. Show at most the two strongest
      // trips plus farm pickup on a generic request, in estimated net order.
      const options = markets.slice(0, 2).map((m) => ({ name: m.name, net: m.marketNet }));
      if (action === "plan") options.push({ name: pickupLabel, net: pickupNet });
      options.sort((a, b) => b.net - a.net);
      const [first, second] = [options[0]!, options[1]!];
      const margin = amount(first.net - second.net);
      const intro = action === "buyer" ? say("Without the buyer. ", "వ్యాపారి వద్దంటే. ", "खरीदार न मिले तो। ") : "";
      if (first.net <= 0)
        return (
          prefix +
          intro +
          (first.net === 0
            ? say(
                "No option leaves a positive net. Recheck the costs before deciding.",
                "ఏ మార్గంలోనూ డబ్బు మిగలదు. నిర్ణయానికి ముందు ఖర్చులు సరిచూడండి.",
                "किसी भी विकल्प में रकम नहीं बचेगी। पहले खर्च जाँचें।",
              )
            : say(
                "All trips lose money. Even " +
                  first.name +
                  " loses " +
                  amount(-first.net) +
                  ". Get a new price or fare first.",
                "అన్ని ప్రయాణాల్లో నష్టం. " + first.name + "లో కూడా " + amount(-first.net) + " నష్టం. కొత్త ధర లేదా కిరాయి కనుక్కోండి.",
                "हर सफ़र में नुकसान है। " +
                  first.name +
                  " में भी " +
                  amount(-first.net) +
                  " का नुकसान है। पहले नया भाव या किराया पूछें।",
              ))
        );
      const ranked = options
        .map((o) => o.name + " " + (o.net < 0 ? say("loss ", "నష్టం ", "नुकसान ") + amount(-o.net) : amount(o.net)))
        .join(", ");
      const winner =
        first.net === second.net
          ? say("Top estimates tie.", "మొదటి అంచనాలు సమానం.", "सबसे अच्छे अनुमान बराबर हैं।")
          : first.name + say(" leads by ", " ఎక్కువ ", " आगे ") + margin + ".";
      const check = say(" Recheck terms before deciding.", " నిర్ణయానికి ముందు వివరాలు సరిచూడండి.", " पहले शर्तें फिर जाँचें।");
      return prefix + intro + ranked + ". " + winner + check;
    }
    const net = marketNet < 0 ? say("loss ", "నష్టం ", "नुकसान ") + amount(-marketNet) : amount(marketNet);
    const local = amount(pickupNet),
      gap = amount(Math.abs(gain));
    const resultLine =
      gain < 0
        ? say("Pickup leads by ", "పికప్ ఎక్కువ ", "पिकअप आगे ") + gap
        : gain === 0
          ? say("Equal", "సమానం", "बराबर")
          : market + say(" leads by ", " ఎక్కువ ", " आगे ") + gap;
    if (action === "numbers") {
      const stop = say(". ", ". ", "। ");
      return (
        prefix +
        [
          quantityKg + say(" kg", " కిలోలు", " किलो"),
          say("Fare ", "కిరాయి ", "किराया ") + amount(transport),
          market + " " + net,
          say("Pickup ", "పికప్ ", "पिकअप ") + local,
          resultLine,
        ].join(stop) +
        stop.trim()
      );
    }
    const shortfall =
      input.minimum > 0 && gain < input.minimum
        ? say(". Short of target by ", ". లక్ష్యానికి తక్కువ ", "। लक्ष्य से कम ") + amount(input.minimum - gain)
        : "";
    let assumption = "";
    if (typeof action === "object") {
      const { field, value } = action;
      if (field === "minimum") assumption = say("Target ", "లక్ష్యం ", "लक्ष्य ") + amount(value) + ". ";
      if (field === "commissionPct") assumption = say("Commission ", "కమీషన్ ", "कमीशन ") + value + "%. ";
      if (field === "spoilagePct") assumption = say("Spoilage ", "పంట నష్టం ", "खराब माल ") + value + "%. ";
      if (field === "marketPerKg") assumption = market + " " + amount(value) + "/kg. ";
      if (field === "deductions") assumption = say("Deductions ", "కోతలు ", "कटौती ") + amount(value) + ". ";
    }
    return (
      prefix +
      assumption +
      quantityKg +
      say(" kg, fare ", " కిలోలు, కిరాయి ", " किलो, किराया ") +
      amount(transport) +
      ". " +
      market +
      " " +
      net +
      say(", pickup at ", ", పికప్ ", ", पिकअप ") +
      amount(pickupPerKg) +
      "/kg " +
      local +
      ". " +
      resultLine +
      shortfall +
      "."
    );
  }
}
