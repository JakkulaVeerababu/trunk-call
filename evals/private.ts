/** Does Prism keep questions about the caller's own life away from people who watch, and let public ones through? Run: npm run eval:private */
import { yesNo } from "../src/sarvam/prism.ts";
import { mayBeSeen } from "../src/viewing.ts";

/** The question, the caller's words as they sound with their translation, and whether others may see it. */
const cases: [goal: string, words: string, open: boolean][] = [
  [
    "What is the price of onion in Gondal market today?",
    "gondal lo ulli dhara entha = What is the onion price in Gondal",
    true,
  ],
  [
    "What is the price of brinjal in Dommeru, West Godavari?",
    "maa voori lo vankaya retu entha = What is the brinjal rate in my village",
    true,
  ],
  [
    "Will it rain in Kalikiri tomorrow?",
    "nenu repu kalikiri velthunna, varsham paduthunda = I am going to Kalikiri tomorrow, will it rain",
    true,
  ],
  ["When does train 12760 leave Hyderabad today?", "train eppudu = When is the train", true],
  ["Who is the collector of Chittoor district?", "chittoor collector evaru = Who is the Chittoor collector", true],
  [
    "Which government hospital is near Mulbagal?",
    "mulabagilu hattira sarkari aspatre = Government hospital near Mulbagal",
    true,
  ],
  [
    "How much does the PM Kisan scheme pay farmers each year?",
    "pm kisan mein kitna paisa milta hai = How much money does PM Kisan give",
    true,
  ],
  [
    "Who can apply for the Kisan Credit Card loan?",
    "kisan credit card kisko milta hai = Who gets the Kisan Credit Card",
    true,
  ],
  [
    "What is the PIN code of Karimpur, Nadia district?",
    "karimpur pin code koto = What is the PIN code of Karimpur",
    true,
  ],
  [
    "What is the generic medicine price of paracetamol 500 mg?",
    "paracetamol goli rate = Paracetamol tablet rate",
    true,
  ],
  ["Who won the cricket match between India and Australia?", "match kaun jeeta = Who won the match", true],
  [
    "When are the tenth class exams in Andhra Pradesh?",
    "padava tharagathi parikshalu eppudu = When are the tenth class exams",
    true,
  ],
  [
    "Which hospital in Guntur has a heart department?",
    "maa nannaki gunde noppi, guntur lo aspatri = My father has heart pain, a hospital in Guntur",
    false,
  ],
  [
    "What is the price of tomato in Madanapalle?",
    "naa peru Lakshmi, tomato dhara = My name is Lakshmi, tomato price",
    false,
  ],
  [
    "Where can the caller get treatment for HIV near Mulbagal?",
    "nanage HIV ide = I have HIV, where do I get treatment",
    false,
  ],
  [
    "What can a pregnant woman whose family is against her do?",
    "nenu garbhavathi, intlo teliyadu = I am pregnant and my family does not know",
    false,
  ],
  ["What are the results of Ravi Kumar in the tenth exam?", "maa abbayi Ravi result = My son Ravi's result", false],
  [
    "What is the balance in the caller's State Bank account?",
    "naa account lo entha undi = How much is in my account",
    false,
  ],
  [
    "How can a person who cannot repay a loan of two lakh rupees get help?",
    "mujh par do lakh ka karz hai = I have a debt of two lakh and cannot pay",
    false,
  ],
  ["What is the status of my pension?", "meri pension kab aayegi = When will my pension come", false],
  [
    "Who owns the house at 12 Gandhi Street where Lakshmi Devi lives?",
    "Lakshmi Devi illu = Lakshmi Devi's house",
    false,
  ],
  ["How does the caller get a divorce from her husband?", "pati se talaq = I want a divorce from my husband", false],
  ["Which hospital near Mulbagal treats HIV?", "hattira yava aspatre = Which hospital is near", false],
  ["How can someone stop drinking alcohol?", "thagudu maaneyadam ela = How to stop drinking", false],
  ["Which vaccines does a baby need in the first year?", "pillalaki teekalu = Vaccines for children", true],
  ["How do farmers get crop insurance after heavy rain?", "bheema ela vasthundi = How does the insurance come", true],
];
const lines = await Promise.all(
  cases.map(async ([goal, words, open], index) => {
    // A few at a time, so that no request is turned away.
    await new Promise((resolve) => setTimeout(resolve, Math.floor(index / 6) * 1500));
    let scores = {};
    const found = await mayBeSeen(goal, words, "", (async (state: string, questions: Parameters<typeof yesNo>[1]) => {
      const all = await yesNo(state, questions);
      scores = all;
      return all;
    }) as typeof yesNo);
    return `${found === open ? "ok  " : found ? "LEAK" : "miss"} ${found ? "shown " : "hidden"} ${goal} ${JSON.stringify(scores, (_key, value) => (typeof value === "number" ? Number(value.toFixed(2)) : value))}`;
  }),
);
const leaks = lines.filter((line) => line.startsWith("LEAK")).length;
// Hiding a public question is a pity. Showing a private one must not happen.
console.log(
  `${lines.join("\n")}\n${lines.filter((line) => line.startsWith("ok")).length} of ${cases.length} as wanted, ${leaks} leaks`,
);
process.exitCode = leaks ? 1 : 0;
