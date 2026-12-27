import { createHmac, randomInt } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readProfile } from "./evidence.ts";

export interface Farm {
  village: string;
  crop: string;
  transport: number;
}
const crops = [
  ["tomato", "tomatoes", "టమాటా", "టమాటాలు", "టమాట", "टमाटर", "tamata", "tamatar"],
  ["onion", "onions", "ఉల్లి", "ఉల్లిపాయలు", "प्याज", "प्याज़", "pyaaz", "ullipaya"],
  ["potato", "potatoes", "బంగాళాదుంపలు", "आलू", "aloo"],
  ["brinjal", "brinjals", "వంకాయ", "बैंगन", "vankaya", "baingan"],
];
const plain = (s: string) =>
  s
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.?!।]+$/u, "")
    .replace(/[०-९౦-౯]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0xc66 : 0x966)))
    .replace(/\s+/g, " ");
const prefix =
  /^(?:remember (?:my )?farm|farm profile|use (?:my )?farm|save (?:my )?farm|forget (?:my )?farm|నా పొలం|పొలం సేవ్|పొలం తొలగించు|मेरा खेत|खेत सहेजें|खेत हटाएँ)(?: |$)/u;
export const isFarmCommand = (s: string) => prefix.test(plain(s));
type Draft = { farm: Farm; until: number; owner: string };
const life = 30 * 86400_000;
const file = new URL("../data/farm-profiles.sqlite", import.meta.url);
const draftPattern =
  /^(?:remember (?:my )?farm|నా పొలం|मेरा खेत)\s+([\p{L}\p{M} .'-]{2,48}?)[, ]+([\p{L}\p{M}]+)[, ]+(?:(?:freight|transport|రవాణా|भाड़ा) )?₹?([0-9]{1,6})(?: rupees| రూపాయలు| रुपये)?$/u;

/** Codes separate profiles on a shared handset. They cannot authorize transactions. */
export class FarmMemory {
  private db?: DatabaseSync;
  private drafts = new Map<string, Draft>();
  private secret: string;
  private ephemeral: boolean;
  constructor(secret: string, ephemeral = !!process.env.NODE_TEST_CONTEXT) {
    this.secret = secret;
    this.ephemeral = ephemeral;
  }
  private storage() {
    if (this.db) return this.db;
    if (!this.ephemeral) mkdirSync(new URL(".", file), { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(this.ephemeral ? ":memory:" : file);
    db.exec(
      "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS farms(owner TEXT, token TEXT PRIMARY KEY, until INTEGER, village TEXT, crop TEXT, transport INTEGER); CREATE TABLE IF NOT EXISTS tries(owner TEXT PRIMARY KEY, until INTEGER, count INTEGER)",
    );
    this.db = db;
    return db;
  }
  sweep(now = Date.now()) {
    for (const [id, d] of this.drafts) if (d.until <= now) this.drafts.delete(id);
    if (!this.db && (this.ephemeral || !existsSync(file))) return;
    const db = this.storage();
    db.prepare("DELETE FROM farms WHERE until<=?").run(now);
    db.prepare("DELETE FROM tries WHERE until<=?").run(now);
  }
  close() {
    this.db?.close();
    this.db = undefined;
    this.drafts.clear();
  }
  forgetTurn(id: string) {
    this.drafts.delete(id);
  }
  turn(
    number: string,
    id: string,
    input: string,
    lang: string,
    use: (f?: Farm) => void,
    now = Date.now(),
  ): string | null {
    const words = plain(input);
    const draft = this.drafts.get(id);
    this.drafts.delete(id);
    if (!isFarmCommand(words)) return null;
    const say = (en: string, te: string, hi: string) => (lang === "te" ? te : lang === "hi" ? hi : en);
    const noAccess = say("I couldn't open that farm profile.", "ఆ పొలం వివరాలు తెరవలేకపోయాను.", "खेत की जानकारी नहीं खुली।");
    if (!/^\+91[6-9]\d{9}$/.test(number) || this.secret.length < 20) return noAccess;
    const digest = (value: string) =>
      createHmac("sha256", this.secret)
        .update("farm-v1/" + value)
        .digest("hex");
    const owner = digest(number);
    const help = say(
      "Say remember farm, village, crop and trip cost. For example, remember farm Kalikiri tomato 1400. Say use farm or forget farm with your six digit farm code.",
      "నా పొలం, గ్రామం, పంట, రవాణా ఖర్చు చెప్పండి. ఉదాహరణకు నా పొలం కలికిరి టమాటా 1400. పాత వివరాలకు నా పొలం అని ఆరు అంకెల కోడ్ చెప్పండి.",
      "मेरा खेत, गाँव, फसल और भाड़ा बोलें। जैसे मेरा खेत कलिकिरी टमाटर 1400। पहले से सहेजे खेत के लिए मेरा खेत और अपना छह अंक का कोड बोलें।",
    );
    const form = draftPattern.exec(words);
    if (form) {
      const village = readProfile({ village: form[1] })?.village;
      const crop = crops.find((row) => row.includes(form[2]!))?.[0];
      const transport = Number(form[3]);
      if (!village || village.split(" ").length > 4 || !crop) return help;
      this.drafts.set(id, { owner, until: now + 60000, farm: { village, crop, transport } });
      return say(
        village +
          ", " +
          crop +
          ", trip cost " +
          transport +
          " rupees. Say save farm to remember for 30 days, or cancel.",
        village + ", " + form[2] + ", రవాణా " + transport + " రూపాయలు. 30 రోజులు గుర్తుంచుకోవడానికి పొలం సేవ్ అనండి లేదా వద్దు అనండి.",
        village + ", " + form[2] + ", भाड़ा " + transport + " रुपये। 30 दिन के लिए खेत सहेजें बोलें या मना करें।",
      );
    }
    const save = /^(save (my )?farm|పొలం సేవ్|खेत सहेजें)$/u.test(words);
    const code = /^(use (?:my )?farm|forget (?:my )?farm|నా పొలం|పొలం తొలగించు|मेरा खेत|खेत हटाएँ)\s+([0-9 -]+)$/u.exec(words);
    if (!save && !code) return help;
    this.sweep(now);
    const db = this.storage();
    if (save) {
      if (!draft || draft.owner !== owner || draft.until <= now) return help;
      if (Number(db.prepare("SELECT count(*) AS n FROM farms WHERE owner=?").get(owner)?.n) >= 5)
        return say(
          "This phone already has five farm profiles.",
          "ఈ ఫోన్‌లో ఇప్పటికే ఐదు పొలం వివరాలు ఉన్నాయి.",
          "इस फ़ोन में पहले से पाँच खेत सहेजे गए हैं।",
        );
      const pin = String(randomInt(100000, 1000000));
      const f = draft.farm;
      db.prepare("INSERT INTO farms VALUES (?,?,?,?,?,?)").run(
        owner,
        digest(number + "/" + pin),
        now + life,
        f.village,
        f.crop,
        f.transport,
      );
      use(f);
      const digits = pin.split("").join(" ");
      return say(
        "Saved for 30 days. Keep this farm code private. " + digits + ". Say use farm or forget farm with this code.",
        "30 రోజులు భద్రపరిచాను. మీ పొలం కోడ్ " + digits + ". రహస్యంగా ఉంచండి. నా పొలం లేదా పొలం తొలగించు అని కోడ్ చెప్పండి.",
        "30 दिन के लिए सहेजा। खेत का कोड " + digits + " निजी रखें। मेरा खेत या खेत हटाएँ के साथ कोड बोलें।",
      );
    }
    const pin = code![2]!.replace(/[ -]/g, "");
    if (!/^\d{6}$/.test(pin)) return help;
    if (Number(db.prepare("SELECT count FROM tries WHERE owner=?").get(owner)?.count ?? 0) >= 5) return noAccess;
    const token = digest(number + "/" + pin);
    const item = db.prepare("SELECT village,crop,transport FROM farms WHERE owner=? AND token=?").get(owner, token);
    if (!item) {
      db.prepare("INSERT INTO tries VALUES(?,?,1) ON CONFLICT(owner) DO UPDATE SET count=count+1").run(
        owner,
        now + 600000,
      );
      return noAccess;
    }
    if (/^(forget|పొలం తొలగించు|खेत हटाएँ)/u.test(words)) {
      db.prepare("DELETE FROM farms WHERE token=?").run(token);
      use(undefined);
      return say(
        "Farm profile deleted. Existing alerts are unchanged.",
        "పొలం వివరాలు తొలగించాను. పాత అలర్ట్‌లు అలాగే ఉంటాయి.",
        "खेत की जानकारी हटा दी। मौजूदा अलर्ट जारी रहेंगे।",
      );
    }
    const f = { village: String(item.village), crop: String(item.crop), transport: Number(item.transport) };
    use(f);
    return say(
      f.village + ", " + f.crop + ", trip cost " + f.transport + " rupees. Please confirm the route when you compare.",
      f.village + ", " + f.crop + ", రవాణా " + f.transport + " రూపాయలు. పోల్చేటప్పుడు దారి చెప్పండి.",
      f.village + ", " + f.crop + ", भाड़ा " + f.transport + " रुपये। तुलना करते समय रास्ता बताइए।",
    );
  }
}
