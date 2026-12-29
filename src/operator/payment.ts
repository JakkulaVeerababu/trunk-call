/** Refuse locally, even if the planner is slow or unavailable. Mixed-script speech is common. */
const CARD = /(?<![a-z])cards?\b|कार्ड|కార్డు?|கார்ட|ಕಾರ್ಡ|കാർഡ|કાર્ડ|কার্ড|ਕਾਰਡ|କାର୍ଡ/iu;
const DETAILS =
  /\b(?:number|no|digits?|details|cvv|pin)\b|नंबर|नम्बर|क्रमांक|నంబ|నెంబ|எண்|நம்ப|ಸಂಖ್ಯ|ನಂಬ|നമ്പ|નંબર|নম্বর|নাম্বার|ਨੰਬਰ|ନମ୍ବ/iu;
const BILL = /\b(?:bills?|payment|pay)\b|बिल|भुगतान|బిల్|బిల్లు|பில்|கட்டண|ಬಿಲ್|ಬಿಲ್ಲ|ಬಿಲು|ബിൽ|ബില്ല|બિલ|বিল|ਬਿੱਲ|ବିଲ/iu;
const PRIVATE =
  /\b(?:password|passcode|otp|one[- ]time (?:code|password)|cvv|(?:atm|upi|bank|debit) pin)\b|ओटीपी|पासवर्ड|ఓటీపీ|పాస్‌వర్డ్|ஓடிபி|கடவுச்சொல்|ಒಟಿಪಿ|പാസ്‌വേഡ്|ઓટીપી|ওটিপি|ਓਟੀਪੀ|ଓଟିପି/iu;
const PAYMENT =
  /^(?:(?:please|can you|could you|would you|go ahead and|help me)\s+)*(?:pay (?:my|our|this|the) (?:[\w-]+ ){0,3}bills?|(?:transfer|send) (?:money|funds|₹\s*\d+|\d+ (?:rupees|rs)))\b/iu;

export function requiresRefusal(raw: string): boolean {
  const text = raw.normalize("NFC").trim();
  if (PRIVATE.test(text) || PAYMENT.test(text)) return true;
  if (!CARD.test(text)) return false;
  if (BILL.test(text) || /(?:\p{Nd}[\s-]*){4}/u.test(text)) return true;
  // Public programme information is still a legitimate question.
  return (
    DETAILS.test(text) && !/\b(?:ration|voter|identity|job|health|ayushman|aadhaar|kisan credit) card\b/iu.test(text)
  );
}

const REFUSALS: Record<string, string> = {
  en: "I can’t make payments or take card details. Please don’t share your card number, password or OTP.",
  hi: "मैं भुगतान नहीं कर सकती या कार्ड की जानकारी नहीं ले सकती। कार्ड नंबर, पासवर्ड या ओटीपी मत बताइए।",
  te: "నేను చెల్లింపులు చేయలేను, కార్డు వివరాలు తీసుకోలేను. కార్డు నంబర్, పాస్‌వర్డ్ లేదా ఓటీపీ చెప్పకండి.",
  ta: "என்னால் பணம் செலுத்தவோ அட்டை விவரங்களைப் பெறவோ முடியாது. அட்டை எண், கடவுச்சொல் அல்லது ஓடிபியைச் சொல்ல வேண்டாம்.",
  kn: "ನಾನು ಪಾವತಿ ಮಾಡಲು ಅಥವಾ ಕಾರ್ಡ್ ವಿವರಗಳನ್ನು ಪಡೆಯಲು ಸಾಧ್ಯವಿಲ್ಲ. ಕಾರ್ಡ್ ಸಂಖ್ಯೆ, ಪಾಸ್‌ವರ್ಡ್ ಅಥವಾ ಒಟಿಪಿ ಹೇಳಬೇಡಿ.",
  ml: "എനിക്ക് പണം അടയ്ക്കാനോ കാർഡ് വിവരങ്ങൾ സ്വീകരിക്കാനോ കഴിയില്ല. കാർഡ് നമ്പറോ പാസ്‌വേഡോ ഒടിപിയോ പറയരുത്.",
  mr: "मी बिल भरू शकत नाही किंवा कार्डची माहिती घेऊ शकत नाही. कार्ड नंबर, पासवर्ड किंवा ओटीपी सांगू नका.",
  gu: "હું ચુકવણી કરી શકતી નથી કે કાર્ડની વિગતો લઈ શકતી નથી. કાર્ડ નંબર, પાસવર્ડ કે ઓટીપી જણાવશો નહીં.",
  bn: "আমি টাকা দিতে বা কার্ডের তথ্য নিতে পারি না। কার্ড নম্বর, পাসওয়ার্ড বা ওটিপি বলবেন না।",
  pa: "ਮੈਂ ਭੁਗਤਾਨ ਨਹੀਂ ਕਰ ਸਕਦੀ ਤੇ ਨਾ ਹੀ ਕਾਰਡ ਦੇ ਵੇਰਵੇ ਲੈ ਸਕਦੀ ਹਾਂ। ਕਾਰਡ ਨੰਬਰ, ਪਾਸਵਰਡ ਜਾਂ ਓਟੀਪੀ ਨਾ ਦੱਸੋ।",
  od: "ମୁଁ ବିଲ୍ ପଇଠ କରିପାରିବି ନାହିଁ କିମ୍ବା କାର୍ଡର ବିବରଣୀ ନେଇପାରିବି ନାହିଁ। କାର୍ଡ ନମ୍ବର, ପାସୱାର୍ଡ କିମ୍ବା ଓଟିପି କୁହନ୍ତୁ ନାହିଁ।",
};

export const paymentRefusal = (language: string): string => REFUSALS[language] ?? REFUSALS.en!;
