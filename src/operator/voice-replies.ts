import { mentionsHackathon } from "./spoken-events.ts";

// Kept local: even if the provider is busy or out of credit a caller gets a
// truthful reply. Never include an exception, a guessed fact or an old answer.
const phrases: Record<string, readonly [string, string, string]> = {
  en: [
    "I’ve stopped.",
    "I could not verify that. Could you give me one more detail?",
    "I couldn't verify that hackathon. Could you give me its exact name or the organizer?",
  ],
  te: [
    "ఆపాను.",
    "ఆ సమాచారం నిర్ధారించలేకపోయాను. ఇంకొంచెం వివరంగా చెబుతారా?",
    "ఆ హ్యాకథాన్ వివరాలు నిర్ధారించలేకపోయాను. దాని పూర్తి పేరు లేదా నిర్వాహకుల పేరు చెబుతారా?",
  ],
  hi: [
    "रोक दिया।",
    "इसकी पुष्टि नहीं हो सकी। थोड़ा और बताएँगे?",
    "इस हैकाथॉन की पुष्टि नहीं हो सकी। इसका पूरा नाम या आयोजक का नाम बताएँगे?",
  ],
  ta: [
    "நிறுத்திவிட்டேன்.",
    "அதை உறுதிப்படுத்த முடியவில்லை. இன்னும் கொஞ்சம் விவரம் சொல்ல முடியுமா?",
    "இந்த ஹேக்கத்தானை உறுதிப்படுத்த முடியவில்லை. அதன் முழுப் பெயர் அல்லது நடத்துபவரின் பெயரைச் சொல்ல முடியுமா?",
  ],
  kn: [
    "ನಿಲ್ಲಿಸಿದೆ.",
    "ಅದನ್ನು ಖಚಿತಪಡಿಸಲು ಆಗಲಿಲ್ಲ. ಸ್ವಲ್ಪ ವಿವರವಾಗಿ ಹೇಳುತ್ತೀರಾ?",
    "ಆ ಹ್ಯಾಕಥಾನ್ ಖಚಿತಪಡಿಸಲು ಆಗಲಿಲ್ಲ. ಪೂರ್ಣ ಹೆಸರು ಅಥವಾ ಆಯೋಜಕರ ಹೆಸರು ಹೇಳುತ್ತೀರಾ?",
  ],
  ml: [
    "നിർത്തി.",
    "അത് ഉറപ്പാക്കാൻ കഴിഞ്ഞില്ല. കുറച്ചുകൂടി വിശദമായി പറയാമോ?",
    "ആ ഹാക്കത്തോൺ സ്ഥിരീകരിക്കാൻ കഴിഞ്ഞില്ല. മുഴുവൻ പേരോ സംഘാടകന്റെ പേരോ പറയാമോ?",
  ],
  mr: [
    "थांबवलं.",
    "खात्री करता आली नाही. थोडं अधिक सांगाल का?",
    "या हॅकाथॉनची खात्री करता आली नाही. पूर्ण नाव किंवा आयोजकाचं नाव सांगाल का?",
  ],
  gu: [
    "અટકાવી દીધું.",
    "ખાતરી થઈ શકી નથી. થોડી વધુ માહિતી આપશો?",
    "આ હેકાથોનની ખાતરી થઈ શકી નથી. પૂરું નામ કે આયોજકનું નામ કહેશો?",
  ],
  bn: [
    "থামিয়েছি।",
    "নিশ্চিত করতে পারিনি। আর একটু বিস্তারিত বলবেন?",
    "এই হ্যাকাথনের তথ্য যাচাই করতে পারিনি। পুরো নাম বা আয়োজকের নাম বলবেন?",
  ],
  pa: ["ਰੋਕ ਦਿੱਤਾ।", "ਇਸ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋ ਸਕੀ। ਥੋੜ੍ਹਾ ਹੋਰ ਦੱਸੋਗੇ?", "ਇਸ ਹੈਕਾਥੌਨ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋ ਸਕੀ। ਪੂਰਾ ਨਾਂ ਜਾਂ ਪ੍ਰਬੰਧਕ ਦਾ ਨਾਂ ਦੱਸੋਗੇ?"],
  od: [
    "ବନ୍ଦ କରିଦେଲି।",
    "ଏହା ନିଶ୍ଚିତ କରିପାରିଲି ନାହିଁ। ଆଉ ଟିକେ ବିସ୍ତାରରେ କହିବେ କି?",
    "ଏହି ହ୍ୟାକାଥନ୍ ବିଷୟରେ ନିଶ୍ଚିତ କରିପାରିଲି ନାହିଁ। ପୂରା ନାମ ବା ଆୟୋଜକଙ୍କ ନାମ କହିବେ କି?",
  ],
};

const words = (lang: string) => phrases[lang] ?? phrases.en!;
export const stoppedWords = (lang: string) => words(lang)[0];
export function failedWords(lang: string, goal: string, queued = false): string {
  if (/\b(?:weather|rain|forecast|temperature)\b/iu.test(goal)) {
    if (lang === "te") return /\brain\b/iu.test(goal) ? "వర్షం సమాచారం దొరకలేదు." : "వాతావరణ సమాచారం దొరకలేదు.";
    if (lang === "en") return "I couldn’t verify the forecast.";
    if (lang === "hi") return "मौसम की पुष्टि नहीं हो सकी।";
  }
  if (lang === "en" && /\b(?:when|what time|hours)\b.{0,80}\bopen(?:ing)?\b/iu.test(goal))
    return "I couldn’t verify the opening time.";
  if (lang === "en" && /^who (?:is|was|are)\b/iu.test(goal)) return "I couldn’t verify who that is.";
  if (queued) return words(lang)[1].split(/(?<=[.।?])\s/u)[0]!;
  return words(lang)[mentionsHackathon(goal) ? 2 : 1];
}
