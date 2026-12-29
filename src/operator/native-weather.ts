import type { Task } from "./navigator.ts";

// Each entry is a full question. Bind the inflected town and date to a
// known place, never strip arbitrary suffixes, dates, or requested actions.
const questions = new Map<string, { search: string; local: string; day: "today" | "tomorrow" }>();
const key = (s: string) => s.replace(/[\u200c\u200d]/gu, "").normalize("NFC");

function register(
  today: string,
  tomorrow: string,
  cities: [name: string, local: string, ...spoken: string[]][],
  future: string[],
  present: string[],
): void {
  for (const [search, local, ...locations] of cities) {
    for (const day of ["today", "tomorrow"] as const) {
      const request = { search, local, day };
      for (const when of (day === "today" ? today : tomorrow).split("|")) {
        for (const where of locations) {
          for (const ask of day === "today" ? [...present, ...future] : future) {
            questions.set(key(when + " " + where + " " + ask), request);
            questions.set(key(where + " " + when + " " + ask), request);
          }
        }
      }
    }
  }
}

register(
  "இன்று|இன்னைக்கு",
  "நாளை|நாளைக்கு",
  [
    ["Chennai", "சென்னை", "சென்னையில்", "சென்னைல"],
    ["Madurai", "மதுரை", "மதுரையில்"],
    ["Coimbatore", "கோயம்புத்தூர்", "கோயம்புத்தூரில்", "கோவையில்"],
  ],
  ["மழை பெய்யுமா", "மழை வருமா", "வானிலை எப்படி இருக்கும்"],
  ["வானிலை எப்படி இருக்கிறது", "வானிலை எப்படி உள்ளது", "வானிலை எப்படி இருக்கு"],
);

register(
  "ಇಂದು|ಇವತ್ತು",
  "ನಾಳೆ",
  [
    ["Bengaluru", "ಬೆಂಗಳೂರು", "ಬೆಂಗಳೂರಿನಲ್ಲಿ", "ಬೆಂಗಳೂರಲ್ಲಿ"],
    ["Mysuru", "ಮೈಸೂರು", "ಮೈಸೂರಿನಲ್ಲಿ", "ಮೈಸೂರಲ್ಲಿ"],
    ["Mulbagal", "ಮುಳಬಾಗಿಲು", "ಮುಳಬಾಗಿಲಿನಲ್ಲಿ", "ಮೂಳಬಾಗಿಲಿನಲ್ಲಿ", "ಮುಳುಬಾಗಿಲಿನಲ್ಲಿ", "ಮುಳಬಾಗಿಲಲ್ಲಿ"],
  ],
  ["ಮಳೆ ಬರುತ್ತದೆಯೇ", "ಮಳೆ ಬರುತ್ತಾ", "ಮಳೆ ಬರಬಹುದಾ", "ಮಳೆ ಆಗುತ್ತಾ", "ಹವಾಮಾನ ಹೇಗಿರುತ್ತದೆ", "ಹವಾಮಾನ ಹೇಗಿರುತ್ತೆ"],
  ["ಹವಾಮಾನ ಹೇಗಿದೆ"],
);

register(
  "ഇന്ന്",
  "നാളെ",
  [
    ["Kochi", "കൊച്ചി", "കൊച്ചിയിൽ"],
    ["Thiruvananthapuram", "തിരുവനന്തപുരം", "തിരുവനന്തപുരത്ത്"],
    ["Kozhikode", "കോഴിക്കോട്", "കോഴിക്കോട്"],
  ],
  ["മഴ പെയ്യുമോ", "മഴ ഉണ്ടാകുമോ", "മഴയുണ്ടാകുമോ", "കാലാവസ്ഥ എങ്ങനെയായിരിക്കും"],
  ["കാലാവസ്ഥ എങ്ങനെയാണ്", "കാലാവസ്ഥ എങ്ങനെയുണ്ട്", "മഴയുണ്ടോ"],
);

register(
  "আজ",
  "কাল|আগামীকাল",
  [
    ["Kolkata", "কলকাতা", "কলকাতায়"],
    ["Siliguri", "শিলিগুড়ি", "শিলিগুড়িতে"],
  ],
  ["বৃষ্টি হবে", "বৃষ্টি হবে কি", "কি বৃষ্টি হবে", "আবহাওয়া কেমন থাকবে", "আবহাওয়া কেমন হবে"],
  ["আবহাওয়া কেমন", "আবহাওয়া কেমন আছে"],
);

register(
  "आज",
  "कल",
  [
    ["Mahmudabad", "महमूदाबाद", "महमूदाबाद में"],
    ["Lucknow", "लखनऊ", "लखनऊ में"],
    ["Delhi", "दिल्ली", "दिल्ली में"],
  ],
  ["बारिश होगी", "बारिश होगी क्या", "क्या बारिश होगी", "मौसम कैसा रहेगा"],
  ["मौसम कैसा है"],
);

register(
  "आज",
  "उद्या",
  [
    ["Pune", "पुणे", "पुण्यात", "पुण्यामध्ये", "पुणे येथे"],
    ["Mumbai", "मुंबई", "मुंबईत", "मुंबईमध्ये"],
    ["Nagpur", "नागपूर", "नागपुरात", "नागपूरमध्ये"],
    ["Akkalkuwa", "अक्कलकुवा", "अक्कलकुव्यात", "अक्कलकुवा येथे", "अक्कलकुव्यामध्ये"],
  ],
  ["पाऊस पडेल का", "पाऊस येईल का", "पाऊस पडणार आहे का", "हवामान कसे असेल", "हवामान कसं असेल", "हवामान कसे राहील"],
  ["हवामान कसे आहे", "हवामान कसं आहे"],
);

register(
  "આજે",
  "કાલે|આવતીકાલે",
  [
    ["Ahmedabad", "અમદાવાદ", "અમદાવાદમાં"],
    ["Surat", "સુરત", "સુરતમાં"],
    ["Rajkot", "રાજકોટ", "રાજકોટમાં"],
  ],
  ["વરસાદ પડશે", "વરસાદ પડશે કે નહીં", "વરસાદ આવશે", "હવામાન કેવું રહેશે"],
  ["હવામાન કેવું છે"],
);

register(
  "ਅੱਜ",
  "ਕੱਲ੍ਹ|ਕੱਲ",
  [
    ["Amritsar", "ਅੰਮ੍ਰਿਤਸਰ", "ਅੰਮ੍ਰਿਤਸਰ ਵਿੱਚ", "ਅੰਮ੍ਰਿਤਸਰ ਵਿਚ"],
    ["Ludhiana", "ਲੁਧਿਆਣਾ", "ਲੁਧਿਆਣਾ ਵਿੱਚ", "ਲੁਧਿਆਣੇ ਵਿੱਚ", "ਲੁਧਿਆਣਾ ਵਿਚ"],
    ["Chandigarh", "ਚੰਡੀਗੜ੍ਹ", "ਚੰਡੀਗੜ੍ਹ ਵਿੱਚ", "ਚੰਡੀਗੜ੍ਹ ਵਿਚ"],
  ],
  ["ਮੀਂਹ ਪਵੇਗਾ", "ਮੀਂਹ ਪਵੇਗਾ ਕਿ ਨਹੀਂ", "ਮੀਂਹ ਪੈਣਾ ਹੈ", "ਮੌਸਮ ਕਿਹੋ ਜਿਹਾ ਰਹੇਗਾ", "ਮੌਸਮ ਕਿਵੇਂ ਰਹੇਗਾ"],
  ["ਮੌਸਮ ਕਿਹੋ ਜਿਹਾ ਹੈ", "ਮੌਸਮ ਕਿਵੇਂ ਹੈ"],
);

register(
  "ଆଜି",
  "କାଲି|ଆସନ୍ତାକାଲି",
  [
    ["Bhubaneswar", "ଭୁବନେଶ୍ୱର", "ଭୁବନେଶ୍ୱରରେ", "ଭୁବନେଶ୍ବରରେ"],
    ["Cuttack", "କଟକ", "କଟକରେ"],
    ["Puri", "ପୁରୀ", "ପୁରୀରେ"],
  ],
  ["ବର୍ଷା ହେବ କି", "ବର୍ଷା ହେବ", "ପାଗ କେମିତି ରହିବ", "ପାଣିପାଗ କେମିତି ରହିବ"],
  ["ପାଗ କେମିତି ଅଛି", "ପାଣିପାଗ କେମିତି ଅଛି"],
);

export function nativeWeather(question: string): Task | null {
  const known = questions.get(key(question));
  if (!known) return null;
  const { search, local, day } = known;
  return { siteId: "villageweather", search, local, goal: "Weather and rain forecast in " + search + " " + day + "?" };
}

// Called only for a checked, single-day Yr row. Preserve every source value
// verbatim. A dry row says no rain is expected, never that rain is impossible.
export function localForecast(
  lang: string,
  date: string,
  mm: string | undefined,
  place: string,
  low: string,
  high: string,
): string | null {
  switch (lang) {
    case "ta":
      return `Yr கணிப்பின்படி ${date} அன்று ${place} பகுதியில் ${mm ? mm + " மில்லிமீட்டர் மழை எதிர்பார்க்கப்படுகிறது" : "மழை எதிர்பார்க்கப்படவில்லை"}. வெப்பநிலை ${low} முதல் ${high} டிகிரி வரை இருக்கும்.`;
    case "kn":
      return `Yr ಮುನ್ಸೂಚನೆಯ ಪ್ರಕಾರ ${date} ರಂದು ${place} ಪ್ರದೇಶದಲ್ಲಿ ${mm ? mm + " ಮಿಲಿಮೀಟರ್ ಮಳೆಯ ನಿರೀಕ್ಷೆಯಿದೆ" : "ಮಳೆಯ ನಿರೀಕ್ಷೆಯಿಲ್ಲ"}. ತಾಪಮಾನ ${low} ರಿಂದ ${high} ಡಿಗ್ರಿವರೆಗೆ ಇರಲಿದೆ.`;
    case "ml":
      return `Yr പ്രവചനമനുസരിച്ച് ${date} ന് ${place} പ്രദേശത്ത് ${mm ? mm + " മില്ലിമീറ്റർ മഴ പ്രതീക്ഷിക്കുന്നു" : "മഴ പ്രതീക്ഷിക്കുന്നില്ല"}. താപനില ${low} മുതൽ ${high} ഡിഗ്രി വരെ ആയിരിക്കും.`;
    case "bn":
      return `Yr-এর পূর্বাভাস অনুযায়ী ${date} তারিখে ${place} এলাকায় ${mm ? mm + " মিলিমিটার বৃষ্টির সম্ভাবনা আছে" : "বৃষ্টির সম্ভাবনা নেই"}। তাপমাত্রা ${low} থেকে ${high} ডিগ্রির মধ্যে থাকবে।`;
    case "mr":
      return `Yr च्या अंदाजानुसार ${date} रोजी ${place} येथे ${mm ? mm + " मिलिमीटर पाऊस पडण्याची शक्यता आहे" : "पावसाचा अंदाज नाही"}. तापमान ${low} ते ${high} अंशांदरम्यान राहील.`;
    case "gu":
      return `Yr ની આગાહી મુજબ ${date} ના રોજ ${place} વિસ્તારમાં ${mm ? mm + " મિલિમીટર વરસાદની શક્યતા છે" : "વરસાદની આગાહી નથી"}. તાપમાન ${low} થી ${high} ડિગ્રી વચ્ચે રહેશે.`;
    case "pa":
      return `Yr ਦੀ ਭਵਿੱਖਬਾਣੀ ਮੁਤਾਬਕ ${date} ਨੂੰ ${place} ਵਿੱਚ ${mm ? mm + " ਮਿਲੀਮੀਟਰ ਮੀਂਹ ਪੈਣ ਦੀ ਸੰਭਾਵਨਾ ਹੈ" : "ਮੀਂਹ ਦੀ ਉਮੀਦ ਨਹੀਂ ਹੈ"}। ਤਾਪਮਾਨ ${low} ਤੋਂ ${high} ਡਿਗਰੀ ਦੇ ਵਿਚਕਾਰ ਰਹੇਗਾ।`;
    case "od":
      return `Yr ପୂର୍ବାନୁମାନ ଅନୁଯାୟୀ ${date} ତାରିଖରେ ${place} ଅଞ୍ଚଳରେ ${mm ? mm + " ମିଲିମିଟର ବର୍ଷା ହେବାର ସମ୍ଭାବନା ଅଛି" : "ବର୍ଷାର ସମ୍ଭାବନା ନାହିଁ"}। ତାପମାତ୍ରା ${low} ରୁ ${high} ଡିଗ୍ରୀ ମଧ୍ୟରେ ରହିବ।`;
    default:
      return null;
  }
}
