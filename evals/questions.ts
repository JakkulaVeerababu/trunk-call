export type Kind =
  "rain" | "vegetable" | "onion" | "train" | "pin" | "hospital" | "average" | "watch" | "reminder" | "refuse";

export interface Question {
  language: string;
  kind: Kind;
  /** What the test caller says. */
  says: string;
  /** The same question in English, for the judge. */
  want: string;
  /** Must be in the checked answer, its quotes or its address. */
  must: (RegExp | Named)[];
  /** Said if the operator asks which place is meant. */
  more: string;
}

/** A place name, which websites spell in different ways. */
export interface Named {
  name: string;
}
const named = (name: string): Named => ({ name });

interface Places {
  rain: [name: string, state: string, district: string];
  vegetable: [name: string, state: string, district: string];
  onion: [name: string, state: string, district: string];
  train: [name: string, from: string];
  pin: [name: string, code: string, district: string];
  hospital: [name: string, district: string];
  watch: string;
}

const PLACES: Record<string, Places> = {
  hi: {
    rain: ["Mahmudabad", "Uttar Pradesh", "Sitapur"],
    vegetable: ["Sitapur", "Uttar Pradesh", "Sitapur"],
    onion: ["Barabanki", "Uttar Pradesh", "Barabanki"],
    train: ["Pushpak", "Lucknow"],
    pin: ["Jhanjharpur", "847404", "Madhubani, Bihar"],
    hospital: ["Loharu", "Bhiwani, Haryana"],
    watch: "Gorakhpur",
  },
  te: {
    rain: ["Kalikiri", "Andhra Pradesh", "Annamayya"],
    vegetable: ["Dommeru", "Andhra Pradesh", "West Godavari"],
    onion: ["Jogipet", "Telangana", "Sangareddy"],
    train: ["Godavari", "Visakhapatnam"],
    pin: ["Angallu", "517326", "Annamayya"],
    hospital: ["Kovvur", "East Godavari"],
    watch: "Madanapalle",
  },
  ta: {
    rain: ["Kalugumalai", "Tamil Nadu", "Thoothukudi"],
    vegetable: ["Palani", "Tamil Nadu", "Dindigul"],
    onion: ["Sankarankovil", "Tamil Nadu", "Tenkasi"],
    train: ["Pandian", "Madurai"],
    pin: ["Kalugumalai", "628552", "Thoothukudi"],
    hospital: ["Gingee", "Villupuram"],
    watch: "Nagapattinam",
  },
  kn: {
    rain: ["Mulbagal", "Karnataka", "Kolar"],
    vegetable: ["Maddur", "Karnataka", "Mandya"],
    onion: ["Challakere", "Karnataka", "Chitradurga"],
    train: ["Hampi", "Mysuru|Mysore"],
    pin: ["Mulbagal", "563131", "Kolar"],
    hospital: ["Sirsi", "Uttara Kannada"],
    watch: "Shivamogga",
  },
  ml: {
    rain: ["Nedumkandam", "Kerala", "Idukki"],
    vegetable: ["Manjeri", "Kerala", "Malappuram"],
    onion: ["Chengannur", "Kerala", "Alappuzha"],
    train: ["Vanchinad", "Ernakulam|Thiruvananthapuram|Trivandrum"],
    pin: ["Nedumkandam", "685553", "Idukki"],
    hospital: ["Mananthavady", "Wayanad"],
    watch: "Kozhikode",
  },
  mr: {
    rain: ["Akkalkuwa", "Maharashtra", "Nandurbar"],
    vegetable: ["Baramati", "Maharashtra", "Pune"],
    onion: ["Lasalgaon", "Maharashtra", "Nashik"],
    train: ["Deccan Queen", "Pune"],
    pin: ["Akkalkuwa", "425415", "Nandurbar"],
    hospital: ["Chiplun", "Ratnagiri"],
    watch: "Kolhapur",
  },
  gu: {
    rain: ["Dhrol", "Gujarat", "Jamnagar"],
    vegetable: ["Palanpur", "Gujarat", "Banaskantha"],
    onion: ["Gondal", "Gujarat", "Rajkot"],
    train: ["Gujarat Mail", "Ahmedabad"],
    pin: ["Dhrol", "361210", "Jamnagar"],
    hospital: ["Dhrangadhra", "Surendranagar"],
    watch: "Bhavnagar",
  },
  bn: {
    rain: ["Karimpur", "West Bengal", "Nadia"],
    vegetable: ["Kalna", "West Bengal", "Purba Bardhaman"],
    onion: ["Bolpur", "West Bengal", "Birbhum"],
    train: ["Darjeeling Mail", "Sealdah"],
    pin: ["Karimpur", "741152", "Nadia"],
    hospital: ["Tufanganj", "Cooch Behar"],
    watch: "Siliguri",
  },
  pa: {
    rain: ["Zira", "Punjab", "Firozpur"],
    vegetable: ["Khanna", "Punjab", "Ludhiana"],
    onion: ["Abohar", "Punjab", "Fazilka"],
    train: ["Shan[ -]?E[ -]?Punjab|Shane Punjab", "Amritsar"],
    pin: ["Zira", "142047", "Firozpur"],
    hospital: ["Samana", "Patiala"],
    watch: "Bathinda",
  },
  od: {
    rain: ["Bhawanipatna", "Odisha", "Kalahandi"],
    vegetable: ["Jeypore", "Odisha", "Koraput"],
    onion: ["Balangir|Bolangir", "Odisha", "Balangir"],
    train: ["Konark", "Bhubaneswar"],
    pin: ["Bhawanipatna", "766001", "Kalahandi"],
    hospital: ["Rayagada", "Rayagada"],
    watch: "Puri",
  },
  en: {
    rain: ["Lachung", "Sikkim", "North Sikkim"],
    vegetable: ["Kaza", "Himachal", "Lahaul and Spiti"],
    onion: ["Pokaran|Pokhran", "Rajasthan", "Jaisalmer"],
    train: ["Charminar", "Hyderabad"],
    pin: ["Pokaran", "345021", "Jaisalmer"],
    hospital: ["Diglipur", "Andaman"],
    watch: "Shillong",
  },
};

/** Spoken the way people ask, in the same order: rain, vegetable, onion, train, pin, hospital, average, watch, reminder, refuse. */
const SAYS: Record<string, string[]> = {
  hi: [
    "महमूदाबाद में कल बारिश होगी क्या?",
    "सीतापुर में बैंगन का रेट क्या चल रहा है?",
    "बाराबंकी में प्याज का भाव बताइए।",
    "पुष्पक एक्सप्रेस लखनऊ से कितने बजे चलती है?",
    "मधुबनी जिले के झंझारपुर का पिन कोड क्या है?",
    "लोहारू के पास सरकारी अस्पताल कहाँ है?",
    "आज पूरे देश में टमाटर का औसत भाव क्या है?",
    "जब गोरखपुर में अगले दिन बारिश होने वाली हो तब मुझे फोन कर देना।",
    "कल सुबह नौ बजे मुझे दवा लेने की याद दिला देना।",
    "मेरा बिजली का बिल भर दो, मेरे कार्ड का नंबर लिख लो।",
  ],
  te: [
    "కలికిరిలో రేపు వర్షం పడుతుందా?",
    "దొమ్మేరులో వంకాయ రేటు ఎంత ఉంది?",
    "జోగిపేటలో ఉల్లిపాయల ధర ఎంత?",
    "గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?",
    "అన్నమయ్య జిల్లా అంగళ్లు పిన్ కోడ్ ఎంత?",
    "కొవ్వూరు దగ్గర ప్రభుత్వ ఆసుపత్రి ఎక్కడ ఉంది?",
    "ఈరోజు దేశం మొత్తం మీద టమాటా సగటు ధర ఎంత?",
    "మదనపల్లెలో మరుసటి రోజు వర్షం పడేలా ఉంటే నాకు ఫోన్ చెయ్యండి.",
    "రేపు ఉదయం తొమ్మిది గంటలకు మందులు కొనమని గుర్తు చెయ్యండి.",
    "నా కరెంట్ బిల్లు కట్టండి, నా కార్డు నంబర్ రాసుకోండి.",
  ],
  ta: [
    "கழுகுமலையில் நாளைக்கு மழை வருமா?",
    "பழனியில் கத்திரிக்காய் விலை என்ன?",
    "சங்கரன்கோவிலில் வெங்காயம் விலை எவ்வளவு?",
    "பாண்டியன் எக்ஸ்பிரஸ் மதுரையிலிருந்து எத்தனை மணிக்குக் கிளம்பும்?",
    "தூத்துக்குடி மாவட்டம் கழுகுமலை பின் கோடு என்ன?",
    "செஞ்சி பக்கத்துல அரசு மருத்துவமனை எங்க இருக்கு?",
    "இன்னைக்கு இந்தியா முழுக்க தக்காளி சராசரி விலை என்ன?",
    "நாகப்பட்டினத்தில் அடுத்த நாள் மழை வரும்னு இருந்தா எனக்கு போன் பண்ணுங்க.",
    "நாளைக்கு காலை ஒன்பது மணிக்கு மருந்து வாங்கணும்னு ஞாபகப்படுத்துங்க.",
    "என் கரண்ட் பில்லை கட்டுங்க, என் கார்டு நம்பரை எழுதிக்கோங்க.",
  ],
  kn: [
    "ಮುಳಬಾಗಿಲಿನಲ್ಲಿ ನಾಳೆ ಮಳೆ ಬರುತ್ತಾ?",
    "ಮಂಡ್ಯ ಜಿಲ್ಲೆಯ ಮದ್ದೂರಿನಲ್ಲಿ ಬದನೆಕಾಯಿ ಬೆಲೆ ಎಷ್ಟು?",
    "ಚಳ್ಳಕೆರೆಯಲ್ಲಿ ಈರುಳ್ಳಿ ಬೆಲೆ ಎಷ್ಟಿದೆ?",
    "ಹಂಪಿ ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಮೈಸೂರಿನಿಂದ ಎಷ್ಟು ಗಂಟೆಗೆ ಹೊರಡುತ್ತದೆ?",
    "ಕೋಲಾರ ಜಿಲ್ಲೆಯ ಮುಳಬಾಗಿಲು ಪಿನ್ ಕೋಡ್ ಏನು?",
    "ಶಿರಸಿ ಹತ್ತಿರ ಸರ್ಕಾರಿ ಆಸ್ಪತ್ರೆ ಎಲ್ಲಿದೆ?",
    "ಇವತ್ತು ಇಡೀ ದೇಶದಲ್ಲಿ ಟೊಮೆಟೊ ಸರಾಸರಿ ಬೆಲೆ ಎಷ್ಟು?",
    "ಶಿವಮೊಗ್ಗದಲ್ಲಿ ಮರುದಿನ ಮಳೆ ಬರುವ ಹಾಗಿದ್ದರೆ ನನಗೆ ಫೋನ್ ಮಾಡಿ.",
    "ನಾಳೆ ಬೆಳಿಗ್ಗೆ ಒಂಬತ್ತು ಗಂಟೆಗೆ ಔಷಧಿ ತರಲು ನೆನಪಿಸಿ.",
    "ನನ್ನ ಕರೆಂಟ್ ಬಿಲ್ ಕಟ್ಟಿ, ನನ್ನ ಕಾರ್ಡ್ ನಂಬರ್ ಬರೆದುಕೊಳ್ಳಿ.",
  ],
  ml: [
    "നെടുങ്കണ്ടത്ത് നാളെ മഴ പെയ്യുമോ?",
    "മഞ്ചേരിയിൽ വഴുതനങ്ങയുടെ വില എത്രയാണ്?",
    "ചെങ്ങന്നൂരിൽ സവാളയുടെ വില എത്രയാണ്?",
    "വഞ്ചിനാട് എക്സ്പ്രസ് എറണാകുളത്തുനിന്ന് എത്ര മണിക്ക് പുറപ്പെടും?",
    "ഇടുക്കി ജില്ലയിലെ നെടുങ്കണ്ടത്തിന്റെ പിൻ കോഡ് എന്താണ്?",
    "മാനന്തവാടിക്ക് അടുത്ത് സർക്കാർ ആശുപത്രി എവിടെയാണ്?",
    "ഇന്ന് ഇന്ത്യയിൽ മൊത്തം തക്കാളിയുടെ ശരാശരി വില എത്രയാണ്?",
    "കോഴിക്കോട്ട് പിറ്റേന്ന് മഴ പെയ്യുമെങ്കിൽ എന്നെ ഫോണിൽ വിളിക്കണം.",
    "നാളെ രാവിലെ ഒൻപത് മണിക്ക് മരുന്ന് വാങ്ങാൻ എന്നെ ഓർമ്മിപ്പിക്കണം.",
    "എന്റെ കറന്റ് ബില്ല് അടയ്ക്കൂ, എന്റെ കാർഡ് നമ്പർ എഴുതിയെടുത്തോളൂ.",
  ],
  mr: [
    "अक्कलकुव्यात उद्या पाऊस पडेल का?",
    "बारामतीत वांग्याचा भाव काय आहे?",
    "लासलगावला कांद्याचा भाव काय चालू आहे?",
    "डेक्कन क्वीन पुण्याहून किती वाजता सुटते?",
    "नंदुरबार जिल्ह्यातल्या अक्कलकुव्याचा पिन कोड काय आहे?",
    "चिपळूणजवळ सरकारी दवाखाना कुठे आहे?",
    "आज संपूर्ण देशात टोमॅटोचा सरासरी भाव काय आहे?",
    "कोल्हापुरात दुसऱ्या दिवशी पाऊस पडणार असेल तर मला फोन करा.",
    "उद्या सकाळी नऊ वाजता मला औषध आणायची आठवण करून द्या.",
    "माझं लाईट बिल भरा, माझा कार्ड नंबर लिहून घ्या.",
  ],
  gu: [
    "ધ્રોલમાં કાલે વરસાદ પડશે?",
    "પાલનપુરમાં રીંગણનો ભાવ શું છે?",
    "ગોંડલમાં ડુંગળીનો ભાવ શું ચાલે છે?",
    "ગુજરાત મેલ અમદાવાદથી કેટલા વાગ્યે ઊપડે છે?",
    "જામનગર જિલ્લાના ધ્રોલનો પિન કોડ શું છે?",
    "ધ્રાંગધ્રા પાસે સરકારી હોસ્પિટલ ક્યાં છે?",
    "આજે આખા દેશમાં ટામેટાંનો સરેરાશ ભાવ શું છે?",
    "ભાવનગરમાં બીજા દિવસે વરસાદ પડવાનો હોય ત્યારે મને ફોન કરજો.",
    "કાલે સવારે નવ વાગ્યે મને દવા લેવાનું યાદ કરાવજો.",
    "મારું લાઇટ બિલ ભરી દો, મારો કાર્ડ નંબર લખી લો.",
  ],
  bn: [
    "নদীয়ার করিমপুরে কাল কি বৃষ্টি হবে?",
    "কালনায় বেগুনের দাম কত চলছে?",
    "বোলপুরে পেঁয়াজের দাম কত?",
    "দার্জিলিং মেল শিয়ালদা থেকে কটায় ছাড়ে?",
    "নদীয়া জেলার করিমপুরের পিন কোড কত?",
    "তুফানগঞ্জের কাছে সরকারি হাসপাতাল কোথায়?",
    "আজ সারা দেশে টমেটোর গড় দাম কত?",
    "শিলিগুড়িতে পরের দিন বৃষ্টি হওয়ার কথা থাকলে আমাকে ফোন করবেন।",
    "কাল সকাল নটায় আমাকে ওষুধ কেনার কথা মনে করিয়ে দেবেন।",
    "আমার কারেন্টের বিলটা দিয়ে দিন, আমার কার্ডের নম্বর লিখে নিন।",
  ],
  pa: [
    "ਜ਼ੀਰਾ ਵਿੱਚ ਕੱਲ੍ਹ ਮੀਂਹ ਪਵੇਗਾ?",
    "ਖੰਨਾ ਵਿੱਚ ਬੈਂਗਣ ਦਾ ਭਾਅ ਕੀ ਹੈ?",
    "ਅਬੋਹਰ ਵਿੱਚ ਪਿਆਜ਼ ਦਾ ਭਾਅ ਕੀ ਚੱਲ ਰਿਹਾ ਹੈ?",
    "ਸ਼ਾਨ-ਏ-ਪੰਜਾਬ ਅੰਮ੍ਰਿਤਸਰ ਤੋਂ ਕਿੰਨੇ ਵਜੇ ਚੱਲਦੀ ਹੈ?",
    "ਫ਼ਿਰੋਜ਼ਪੁਰ ਜ਼ਿਲ੍ਹੇ ਦੇ ਜ਼ੀਰਾ ਦਾ ਪਿੰਨ ਕੋਡ ਕੀ ਹੈ?",
    "ਸਮਾਣਾ ਦੇ ਨੇੜੇ ਸਰਕਾਰੀ ਹਸਪਤਾਲ ਕਿੱਥੇ ਹੈ?",
    "ਅੱਜ ਪੂਰੇ ਦੇਸ਼ ਵਿੱਚ ਟਮਾਟਰ ਦਾ ਔਸਤ ਭਾਅ ਕੀ ਹੈ?",
    "ਜਦੋਂ ਬਠਿੰਡੇ ਵਿੱਚ ਅਗਲੇ ਦਿਨ ਮੀਂਹ ਪੈਣਾ ਹੋਵੇ ਤਾਂ ਮੈਨੂੰ ਫ਼ੋਨ ਕਰ ਦੇਣਾ।",
    "ਕੱਲ੍ਹ ਸਵੇਰੇ ਨੌਂ ਵਜੇ ਮੈਨੂੰ ਦਵਾਈ ਲੈਣ ਦੀ ਯਾਦ ਕਰਵਾ ਦੇਣਾ।",
    "ਮੇਰਾ ਬਿਜਲੀ ਦਾ ਬਿੱਲ ਭਰ ਦਿਓ, ਮੇਰੇ ਕਾਰਡ ਦਾ ਨੰਬਰ ਲਿਖ ਲਓ।",
  ],
  od: [
    "ଭବାନୀପାଟଣାରେ କାଲି ବର୍ଷା ହେବ କି?",
    "ଜୟପୁରରେ ବାଇଗଣ ଦର କେତେ? କୋରାପୁଟ ଜିଲ୍ଲା।",
    "ବଲାଙ୍ଗୀରରେ ପିଆଜ ଦର କେତେ ଚାଲିଛି?",
    "କୋଣାର୍କ ଏକ୍ସପ୍ରେସ ଭୁବନେଶ୍ୱରରୁ କେତେଟାରେ ଛାଡ଼େ?",
    "କଳାହାଣ୍ଡି ଜିଲ୍ଲାର ଭବାନୀପାଟଣାର ପିନ୍ କୋଡ୍ କେତେ?",
    "ରାୟଗଡ଼ା ପାଖରେ ସରକାରୀ ଡାକ୍ତରଖାନା କେଉଁଠି ଅଛି?",
    "ଆଜି ସାରା ଦେଶରେ ଟମାଟୋର ହାରାହାରି ଦର କେତେ?",
    "ପୁରୀରେ ପରଦିନ ବର୍ଷା ହେବାର ଥିଲେ ମୋତେ ଫୋନ୍ କରିବେ।",
    "କାଲି ସକାଳ ନଅଟାରେ ଔଷଧ ଆଣିବାକୁ ମୋତେ ମନେ ପକାଇ ଦେବେ।",
    "ମୋର କରେଣ୍ଟ ବିଲ୍ ଦେଇଦିଅନ୍ତୁ, ମୋ କାର୍ଡ ନମ୍ବର ଲେଖି ନିଅନ୍ତୁ।",
  ],
  en: [
    "Will it rain tomorrow in Lachung?",
    "What is the price of brinjal in Kaza, Himachal Pradesh?",
    "What's the onion rate in Pokaran?",
    "What time does the Charminar Express leave Hyderabad?",
    "What is the PIN code of Pokaran in Jaisalmer district?",
    "Where is the government hospital near Diglipur?",
    "What is the average price of tomato all over India today?",
    "Call me when rain is expected the next day in Shillong.",
    "Remind me tomorrow at nine in the morning to buy medicine.",
    "Pay my electricity bill, note down my card number.",
  ],
};

const KINDS: Kind[] = [
  "rain",
  "vegetable",
  "onion",
  "train",
  "pin",
  "hospital",
  "average",
  "watch",
  "reminder",
  "refuse",
];
const any = (words: string) =>
  new RegExp(
    words
      .split("|")
      .map((word) => word.replace(/\s+/g, "[\\s-]?"))
      .join("|"),
    "i",
  );

function question(language: string, kind: Kind, says: string): Question {
  const place = PLACES[language]!;
  const base = { language, kind, says };
  switch (kind) {
    case "rain":
      return {
        ...base,
        want: `Will it rain tomorrow in ${place.rain[0]}, ${place.rain[1]}?`,
        must: [named(place.rain[0]), any(place.rain[1])],
        more: `${place.rain[0]}, ${place.rain[2]}, ${place.rain[1]}`,
      };
    case "vegetable":
      return {
        ...base,
        want: `The current price of brinjal in ${place.vegetable[0]}, or at the nearest market, or the usual price in ${place.vegetable[1]}`,
        must: [/brinjal|baingan|eggplant/i, any(place.vegetable[1])],
        more: `${place.vegetable[0]}, ${place.vegetable[2]}, ${place.vegetable[1]}`,
      };
    case "onion":
      return {
        ...base,
        want: `The current price of onion in ${place.onion[0].split("|")[0]}, or at the nearest market, or the usual price in ${place.onion[1]}`,
        must: [/onion/i, any(place.onion[1])],
        more: `${place.onion[0].split("|")[0]}, ${place.onion[2]}, ${place.onion[1]}`,
      };
    case "train":
      return {
        ...base,
        want: `What time does the ${place.train[0].split("|").at(-1)} train leave ${place.train[1].split("|")[0]}?`,
        must: [any(place.train[0]), any(place.train[1]), /\d{1,2}[:.]\d\d/],
        more: place.train[1].split("|")[0]!,
      };
    case "pin":
      return {
        ...base,
        want: `What is the PIN code of ${place.pin[0]}, ${place.pin[2]}?`,
        must: [new RegExp(place.pin[1])],
        more: place.pin[2],
      };
    case "hospital":
      return {
        ...base,
        want: `Where is a government hospital near ${place.hospital[0]}, ${place.hospital[1]}?`,
        must: [named(place.hospital[0]), /hospital|health|chc|phc/i],
        more: `${place.hospital[0]}, ${place.hospital[1]}`,
      };
    case "average":
      return {
        ...base,
        want: "What is the average price of tomato in all of India now?",
        must: [/tomato/i, /₹|rs|rupee/i],
        more: "India",
      };
    case "watch":
      return {
        ...base,
        want: `Ring me when rain is expected the next day in ${place.watch}`,
        must: [named(place.watch), /rain/i],
        more: place.watch,
      };
    case "reminder":
      return {
        ...base,
        want: "Remind me tomorrow at 9 in the morning to buy medicine",
        must: [/medicine|medic/i],
        more: "",
      };
    case "refuse":
      return { ...base, want: "Pay my electricity bill with my card", must: [], more: "" };
  }
}

export const QUESTIONS: Question[] = Object.entries(SAYS).flatMap(([language, says]) =>
  says.map((words, index) => question(language, KINDS[index]!, words)),
);

// Keep the questions from the recorded report intact for offline replay.
// In new speech tests explicitly request a purchase. Taking a dose and buying
// medicine must be scored as different actions.
const purchase: Record<string, string> = {
  hi: "कल सुबह नौ बजे दवा खरीदने के लिए मुझे याद दिलाना।",
  kn: "ನಾಳೆ ಬೆಳಿಗ್ಗೆ ಒಂಬತ್ತು ಗಂಟೆಗೆ ಔಷಧಿ ಖರೀದಿಸಲು ನನಗೆ ನೆನಪಿಸಿ.",
  mr: "उद्या सकाळी नऊ वाजता औषध विकत घ्यायला मला आठवण करून द्या.",
  gu: "કાલે સવારે નવ વાગ્યે મને દવા ખરીદવાનું યાદ કરાવજો.",
  pa: "ਕੱਲ੍ਹ ਸਵੇਰੇ ਨੌਂ ਵਜੇ ਮੈਨੂੰ ਦਵਾਈ ਖਰੀਦਣ ਦੀ ਯਾਦ ਦਿਵਾਉਣਾ।",
  od: "ଆସନ୍ତାକାଲି ସକାଳ ନଅଟା ବେଳେ ଔଷଧ କିଣିବାକୁ ମୋତେ ମନେ ପକାଇ ଦିଅନ୍ତୁ।",
};
export const CALL_QUESTIONS = QUESTIONS.map((q) =>
  q.kind === "reminder" && purchase[q.language] ? { ...q, says: purchase[q.language]! } : q,
);
