import type { Language } from "./config.ts";
import { withLocalName } from "./wording.ts";

/** "Which district is Kothapalli in, Kurnool or Krishna?" needs no translation service, and must not wait for one. */
const ASK: Record<string, { state: string; district: string; or: string }> = {
  hi: { state: "{} किस राज्य में है?", district: "{} किस ज़िले में है?", or: "या" },
  te: { state: "{} ఏ రాష్ట్రంలో ఉంది?", district: "{} ఏ జిల్లాలో ఉంది?", or: "లేదా" },
  ta: { state: "{} எந்த மாநிலத்தில் இருக்கிறது?", district: "{} எந்த மாவட்டத்தில் இருக்கிறது?", or: "அல்லது" },
  kn: { state: "{} ಯಾವ ರಾಜ್ಯದಲ್ಲಿದೆ?", district: "{} ಯಾವ ಜಿಲ್ಲೆಯಲ್ಲಿದೆ?", or: "ಅಥವಾ" },
  ml: { state: "{} ഏത് സംസ്ഥാനത്താണ്?", district: "{} ഏത് ജില്ലയിലാണ്?", or: "അല്ലെങ്കിൽ" },
  mr: { state: "{} कोणत्या राज्यात आहे?", district: "{} कोणत्या जिल्ह्यात आहे?", or: "की" },
  gu: { state: "{} કયા રાજ્યમાં છે?", district: "{} કયા જિલ્લામાં છે?", or: "કે" },
  bn: { state: "{} কোন রাজ্যে?", district: "{} কোন জেলায়?", or: "না" },
  pa: { state: "{} ਕਿਹੜੇ ਰਾਜ ਵਿੱਚ ਹੈ?", district: "{} ਕਿਹੜੇ ਜ਼ਿਲ੍ਹੇ ਵਿੱਚ ਹੈ?", or: "ਜਾਂ" },
  od: { state: "{} କେଉଁ ରାଜ୍ୟରେ ଅଛି?", district: "{} କେଉଁ ଜିଲ୍ଲାରେ ଅଛି?", or: "ନା" },
};

/** The question in the caller's language, with their own word for the place, or undefined if it is another question. */
export function placeQuestion(question: string, language: Language, local = ""): string | undefined {
  const match = /^Which (state|district) is (.+?) in(?:, (.+) or (.+))?\?$/.exec(question);
  const words = ASK[language.id];
  if (!match || !words) return undefined;
  const [, area, name, first, second] = match;
  const asked = words[area as "state" | "district"].replace("{}", () => withLocalName(name!, local));
  return first ? `${asked} ${first} ${words.or} ${second}?` : asked;
}
