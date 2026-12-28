import { label } from "./market-data.ts";
import { utterance } from "./market-turn.ts";
import type { ComparisonResult } from "./markets.ts";

export const issueWords: Record<NonNullable<ComparisonResult["marketIssue"]>, [string, string]> = {
  cancelled: ["రకం ఎంచుకోలేదు. పోలిక ఆపాను.", "किस्म नहीं चुनी गई। तुलना रोक दी है।"],
  expired: ["ఈ ధరలు పాతవి. మార్కెట్లను మళ్లీ చూడండి.", "ये भाव पुराने हैं। मंडियों की फिर से जाँच करें।"],
  conflict: ["ప్రభుత్వ రికార్డు, వెబ్‌సైట్ వేర్వేరు ధరలు చూపించాయి. పోలిక ఆపాను.", "सरकारी रिकॉर्ड और वेबसाइट के भाव अलग हैं। तुलना रोक दी है।"],
  unreadable: ["ప్రభుత్వ ధరల రికార్డు తెరవలేకపోయాను. పోలిక ఆపాను.", "सरकारी भाव की फ़ाइल नहीं खुली। तुलना रोक दी है।"],
  missing: ["అన్ని మార్కెట్లలో తాజా ధరలు దొరకలేదు. పోల్చలేను.", "सभी मंडियों के हाल के भाव नहीं मिले। तुलना नहीं कर सकती।"],
  unmatched: [
    "ఒకే రోజు, ఒకే రకానికి ప్రతి మార్కెట్‌లో ఒక్క ధరను నిర్ధారించలేకపోయాను.",
    "एक ही दिन और किस्म का एक स्पष्ट भाव हर मंडी में नहीं मिला।",
  ],
};

const ordinals = [
  /^(?:1|1st|one|first|ఒకటి|ఒకటి అండి|మొదటి|మొదటిది|ఒకటోది|ఒకటవది|వన్|okati|modatidi|एक|पहला|पहली|पहले|ek|pehla)$/,
  /^(?:2|2nd|two|second|రెండు|రెండో|రెండోది|రెండవది|టూ|rendu|rendodi|दो|दूसरा|दूसरी|दूसरे|do|dusra|doosra)$/,
  /^(?:3|3rd|three|third|మూడు|మూడో|మూడోది|మూడవది|త్రీ|moodu|moododi|तीन|तीसरा|तीसरी|तीसरे|teen|teesra)$/,
  /^(?:4|4th|four|fourth|నాలుగు|నాలుగో|నాలుగోది|నాలుగవది|ఫోర్|nalugu|నాల్గవది|चार|चौथा|चौथी|चौथे|char|chaar)$/,
];

export const GRADE_PAGE = ordinals.length;

/** Page-local numbers keep a long table speakable. Never read market prices as choices. */
export function gradeQuestion(choices: readonly string[], more: boolean, language: string): string {
  const list = choices.map((name, i) => i + 1 + ". " + name.replace(/ · /g, " ")).join(". ");
  if (language === "te")
    return "అన్ని మార్కెట్లలో ఈ రకాలు ఉన్నాయి. " + list + ". మీ పంట ఏ రకం? నంబరు చెప్పండి." + (more ? " ఇంకా వినాలంటే ఇంకొన్ని అనండి." : "");
  if (language === "hi")
    return (
      "सभी मंडियों में ये किस्में मिलीं। " + list + "। आपकी फसल कौन सी है? नंबर बताइए।" + (more ? " अगली किस्मों के लिए और कहें।" : "")
    );
  return (
    "These grades match across all markets. " +
    list +
    ". Which is yours? Say the number." +
    (more ? " Say more for the next grades." : "")
  );
}

type Choice = { grade: string } | "cancel" | "more" | "unclear";

/** Only a whole, unambiguous answer to the question just asked can choose a grade.
 * An amount, several choices or a separate request are never implicit permission. */
export function gradeReply(text: string, choices: readonly string[]): Choice {
  const words = utterance(text).toLowerCase();
  if (/^(?:no|neither|none|cancel|stop|వద్దు|కాదు|వదిలేయండి|రద్దు|లేదు|vaddu|नहीं|नही|ना|रद्द|कोई नहीं|छोड़ो)$/.test(words))
    return "cancel";
  if (/^(?:more|next|next page|ఇంకా|ఇంకొన్ని|తర్వాత|inka|और|अगला|आगे)$/.test(words)) return "more";
  const answer = words
    .replace(
      /^(?:please |choose |use |i want )?(?:the )?(?:option |ఆప్షన్ |विकल्प )?(?:number |నంబర్ |నంబరు |नंबर |नम्बर )?/,
      "",
    )
    .replace(/(?: one| option| please| ఆప్షన్| అండి| తీసుకోండి| वाला| वाली| विकल्प| चुनिए)$/, "");
  const index = ordinals.findIndex((re) => re.test(answer));
  if (index >= 0) return choices[index] ? { grade: choices[index] } : "unclear";
  // Only published English labels or unambiguous English variety names. Never strip negation in another script.
  if (!/^[a-z0-9 .&·()'/-]+$/.test(answer) || /^(?:yes|ok|okay|no|\d+)$/.test(answer)) return "unclear";
  const name = label(answer.replace(/^grade /, ""));
  if (!name) return "unclear";
  const matches = choices.filter((grade) => label(grade) === name || label(grade.split("·")[0]!) === name);
  return matches.length === 1 ? { grade: matches[0]! } : "unclear";
}
