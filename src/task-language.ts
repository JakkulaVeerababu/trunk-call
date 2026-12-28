/** Exact private-menu commands only. Never convert a question, negation or partial code into a change. */
const slots = [
  ["first", "1st", "మొదటి", "మొదటిది", "पहला", "पहले"],
  ["second", "2nd", "రెండవ", "రెండో", "రెండవది", "दूसरा", "दूसरे"],
  ["third", "3rd", "మూడవ", "మూడో", "మూడవది", "तीसरा", "तीसरे"],
  ["fourth", "4th", "నాల్గవ", "నాలుగో", "चौथा", "चौथे"],
  ["fifth", "5th", "ఐదవ", "ఐదో", "पाँचवाँ", "पांचवा"],
];
const rank = new Map(slots.flatMap((names, i) => names.map((name) => [name, String(i + 1)] as const)));
export const todayList =
  /^(?:what(?:'s| is) on my (?:list|agenda) today|what (?:tasks |work )?do i have (?:to do )?today|(?:read |list |show )?(?:my tasks (?:for )?today|today's tasks)|(?:నాకు )?(?:ఈరోజు|ఈ రోజు) (?:ఏమేం పనులు ఉన్నాయి|ఏం పనులు ఉన్నాయి|నా పనులు(?: చెప్పు| చెప్పండి)?)|आज (?:मुझे क्या करना है|मेरे (?:क्या )?काम हैं|के काम बताओ))\??$/u;
export function taskCommand(text: string) {
  if (/[?？]/u.test(text)) return text;
  const t = text
    .split(" ")
    .map((word) => rank.get(word) ?? word)
    .join(" ")
    .replace(/^please /u, "")
    .replace(/ (?:please|దయచేసి)$/u, "");
  const verb =
    /^(complete|mark|cancel|postpone|move|reschedule|read|repeat|show) (?:the |my )?(?:task )?([1-5])(?: one| task)?(?: (.+))?$/u.exec(
      t,
    );
  if (verb) {
    const [, v, n, tail] = verb;
    if (v === "mark" && /^(?:as )?(?:done|complete)$/u.test(tail ?? "")) return "done " + n;
    if (!tail && v !== "mark")
      return (
        (v === "complete" ? "done" : v === "repeat" ? "replay" : v === "read" || v === "show" ? "status" : v) + " " + n
      );
    if (tail && ["postpone", "move", "reschedule"].includes(v!))
      return "move " + n + " " + tail.replace(/^(?:to |until )/u, "");
  }
  const local =
    /^([1-5])(?: పని| పనిని| काम| काम को)? (రద్దు చేయి|రద్దు చేయండి|పూర్తయింది|పూర్తి చేయి|रद्द करो|रद्द कर दो|पूरा हो गया|पूरा करो)$/u.exec(
      t,
    );
  if (local) return (/^(?:రద్దు|रद्द)/u.test(local[2]!) ? "cancel " : "done ") + local[1];
  const move = /^([1-5])(?: పని| పనిని| काम| काम को)? ((?:రేపు|कल) .+) (?:మార్చు|మార్చండి|कर दो|बदलो)$/u.exec(t);
  return move ? "move " + move[1] + " " + move[2] : text;
}
