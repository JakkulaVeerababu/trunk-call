/** Short, explicit answers to the question on a one-time reminder.
 * "No", a greeting, or silence cannot authorize another call.
 */
export const CHECK_AGAIN_MINUTES = 15;
export const MAX_CHECK_BACKS = 2;

export function reminderReply(words: string) {
  const text = words
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/[.!।]+$/u, "")
    .replace(/[,，\s]+/gu, " ")
    .trim();
  if (
    /^(?:(?:yes |already )?(?:done|finished|completed|i did it|i've done it|it's done)|mark (?:it |this )?(?:done|complete)|అయింది|అయ్యింది|పూర్తయింది|పూర్తి చేశాను|చేశాను|అయిపోయింది|हो गया|कर दिया|पूरा हो गया|मैंने कर दिया)$/u.test(
      text,
    )
  )
    return "done";
  if (
    /^(?:not yet|no not yet|not done yet|ఇంకా లేదు|ఇంకా కాలేదు|ఇంకా అవ్వలేదు|అవ్వలేదు|अभी नहीं|अभी बाकी है|अभी नहीं हुआ)$/u.test(text)
  )
    return "later";
  if (
    /^(?:no|no thanks|no more calls|don['’]?t call(?: me)? again|no more reminders|వద్దు|మళ్ళీ కాల్ చేయొద్దు|మళ్లీ కాల్ చేయొద్దు|नहीं|फिर मत करना|दोबारा कॉल मत करना)$/u.test(
      text,
    )
  )
    return "decline";
  if (/^(?:yes|yeah|ok|okay|అవును|అవునండి|సరే|हाँ|हां|ठीक है)$/u.test(text)) return "clarify";
  return null;
}

// Keep response keywords identical to the parser even if a translation service
// would have chosen a different synonym.
export function reminderQuestion(lang: string, canRepeat: boolean): string {
  if (lang === "te")
    return (
      "పని పూర్తయిందా? పూర్తయితే అయింది అని చెప్పండి. " +
      (canRepeat ? "పదిహేను నిమిషాల తర్వాత మళ్లీ కాల్ కావాలంటే ఇంకా కాలేదు అని చెప్పండి." : "ఇక మళ్లీ కాల్ చేయను.")
    );
  if (lang === "hi")
    return (
      "क्या काम हो गया? हो गया है तो कहें हो गया। " +
      (canRepeat ? "पंद्रह मिनट बाद फिर कॉल चाहिए तो कहें अभी नहीं।" : "इसके बाद कोई और कॉल नहीं होगी।")
    );
  return (
    "Have you done it? Say done to mark it complete. " +
    (canRepeat ? "Say not yet for one more call in fifteen minutes." : "There will be no more calls for this reminder.")
  );
}
