/** A number from .env. An empty line means the usual value. A typing mistake such as "100 rupees" stops the start, because it would remove a limit. */
export function numberSetting(name: string, usual: number): number {
  const text = process.env[name]?.trim();
  if (!text) return usual;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} in .env must be a number, 0 or more.`);
  return value;
}

export const PORT = numberSetting("PORT", 8787);
export const SARVAM_BASE = "https://api.sarvam.ai";

/** Limits that keep a public link from draining the credits. */
export const WEB_CALL_RUPEES = numberSetting("WEB_CALL_RUPEES", 15);
export const PHONE_CALL_RUPEES = numberSetting("PHONE_CALL_RUPEES", 15);
// A standalone document upload is separate from a call. Keep its smaller allowance.
export const LETTER_RUPEES = Math.min(WEB_CALL_RUPEES || 3, 3);
export const MAX_ACTIVE_CALLS = numberSetting("MAX_ACTIVE_CALLS", 4);
export const MAX_CALL_MS = numberSetting("MAX_CALL_MINUTES", 6) * 60_000;
/** Phone calls that we place. One that nobody answers is free, but it counts here. */
export const MAX_RINGS_PER_DAY = numberSetting("MAX_RINGS_PER_DAY", 40);
export const MAX_CALLS_PER_IP_PER_HOUR = numberSetting("MAX_CALLS_PER_IP_PER_HOUR", 12);

export interface Language {
  id: string;
  english: string;
  native: string;
  /** Realtime speech-to-text code. Odia is or-IN here and od-IN everywhere else. */
  stt: string;
  tts: string;
  voice: string;
  /** So that verbs match the voice, as in Hindi "karti hoon" and "karta hoon". */
  gender: "Female" | "Male";
  greeting: string;
  /** Where most speakers live. Decides between villages that share a name. */
  home: string[];
}

export const LANGUAGES: Language[] = [
  {
    id: "hi",
    english: "Hindi",
    native: "हिन्दी",
    stt: "hi-IN",
    tts: "hi-IN",
    voice: "aparna_hi_customer",
    gender: "Female",
    greeting: "नमस्ते! मैं ट्रंक कॉल का AI ऑपरेटर हूँ। बताइए, इंटरनेट पर आपका क्या काम कर दूँ?",
    home: [
      "Uttar Pradesh",
      "Bihar",
      "Madhya Pradesh",
      "Rajasthan",
      "Haryana",
      "Delhi",
      "Jharkhand",
      "Chhattisgarh",
      "Uttarakhand",
      "Himachal Pradesh",
    ],
  },
  {
    id: "te",
    english: "Telugu",
    native: "తెలుగు",
    stt: "te-IN",
    tts: "te-IN",
    voice: "bindu_te_customer",
    gender: "Female",
    greeting: "నమస్తే! నేను ట్రంక్ కాల్ AI ఆపరేటర్‌ని. చెప్పండి, ఇంటర్నెట్‌లో మీకు ఏ పని చేసిపెట్టాలి?",
    home: ["Andhra Pradesh", "Telangana"],
  },
  {
    id: "ta",
    english: "Tamil",
    native: "தமிழ்",
    stt: "ta-IN",
    tts: "ta-IN",
    voice: "nila_ta_customer",
    gender: "Female",
    greeting: "வணக்கம்! நான் டிரங்க் கால் AI ஆபரேட்டர். சொல்லுங்க, இணையத்தில் உங்களுக்கு என்ன வேலை செய்து தரணும்?",
    home: ["Tamil Nadu", "Puducherry"],
  },
  {
    id: "kn",
    english: "Kannada",
    native: "ಕನ್ನಡ",
    stt: "kn-IN",
    tts: "kn-IN",
    voice: "sahana_kn_customer",
    gender: "Female",
    greeting: "ನಮಸ್ಕಾರ! ನಾನು ಟ್ರಂಕ್ ಕಾಲ್ AI ಆಪರೇಟರ್. ಹೇಳಿ, ಇಂಟರ್ನೆಟ್‌ನಲ್ಲಿ ನಿಮಗೆ ಯಾವ ಕೆಲಸ ಮಾಡಿಕೊಡಲಿ?",
    home: ["Karnataka"],
  },
  {
    id: "ml",
    english: "Malayalam",
    native: "മലയാളം",
    stt: "ml-IN",
    tts: "ml-IN",
    voice: "anagha_ml_companion",
    gender: "Female",
    greeting: "നമസ്കാരം! ഞാൻ ട്രങ്ക് കോൾ AI ഓപ്പറേറ്ററാണ്. പറയൂ, ഇന്റർനെറ്റിൽ എന്ത് കാര്യമാണ് ചെയ്തു തരേണ്ടത്?",
    home: ["Kerala"],
  },
  {
    id: "mr",
    english: "Marathi",
    native: "मराठी",
    stt: "mr-IN",
    tts: "mr-IN",
    voice: "ishita_mr_conversational",
    gender: "Female",
    greeting: "नमस्कार! मी ट्रंक कॉलची AI ऑपरेटर आहे. सांगा, इंटरनेटवर तुमचं कोणतं काम करून देऊ?",
    home: ["Maharashtra"],
  },
  {
    id: "gu",
    english: "Gujarati",
    native: "ગુજરાતી",
    stt: "gu-IN",
    tts: "gu-IN",
    voice: "pooja_gu_customer",
    gender: "Female",
    greeting: "નમસ્તે! હું ટ્રંક કૉલની AI ઑપરેટર છું. બોલો, ઇન્ટરનેટ પર તમારું કયું કામ કરી આપું?",
    home: ["Gujarat"],
  },
  {
    id: "bn",
    english: "Bengali",
    native: "বাংলা",
    stt: "bn-IN",
    tts: "bn-IN",
    voice: "roopa_bn_conversational",
    gender: "Female",
    greeting: "নমস্কার! আমি ট্রাঙ্ক কলের AI অপারেটর। বলুন, ইন্টারনেটে আপনার কোন কাজটা করে দেব?",
    home: ["West Bengal", "Tripura"],
  },
  {
    id: "pa",
    english: "Punjabi",
    native: "ਪੰਜਾਬੀ",
    stt: "pa-IN",
    tts: "pa-IN",
    voice: "anand_pa_customer",
    gender: "Male",
    greeting: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ ਟਰੰਕ ਕਾਲ ਦਾ AI ਆਪਰੇਟਰ ਹਾਂ। ਦੱਸੋ, ਇੰਟਰਨੈੱਟ 'ਤੇ ਤੁਹਾਡਾ ਕਿਹੜਾ ਕੰਮ ਕਰ ਦਿਆਂ?",
    home: ["Punjab"],
  },
  {
    id: "od",
    english: "Odia",
    native: "ଓଡ଼ିଆ",
    stt: "or-IN",
    tts: "od-IN",
    voice: "aparna_hi_customer",
    gender: "Female",
    greeting: "ନମସ୍କାର! ମୁଁ ଟ୍ରଙ୍କ କଲ୍‌ର AI ଅପରେଟର। କୁହନ୍ତୁ, ଇଣ୍ଟରନେଟରେ ଆପଣଙ୍କର କେଉଁ କାମ କରିଦେବି?",
    home: ["Odisha"],
  },
  {
    id: "en",
    english: "English",
    native: "English",
    stt: "en-IN",
    tts: "en-IN",
    voice: "simran_en_customer",
    gender: "Female",
    greeting: "Hello! I'm the Trunk Call AI operator. What can I get done for you on the internet?",
    home: [],
  },
];

export function languageById(id: string | null | undefined): Language {
  return LANGUAGES.find((language) => language.id === id) ?? LANGUAGES[0]!;
}
