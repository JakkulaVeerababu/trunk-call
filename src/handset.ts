import { randomInt } from "node:crypto";
import type { Keeper } from "./watch.ts";
import type { PhoneReply } from "./phone.ts";

type Stage = "confirm" | "scheduled" | "sent" | "unconfirmed" | "connected" | "acknowledged" | "missed" | "cancelled" | "unavailable";
type Trial = { interaction: string; caller: string; expires: number; code: string; watch?: string; due?: number; heardOn?: Set<string>; steps: {state: Stage; at: number}[] };
const minute = 60_000;
const demo = /^(?:(?:start|try|please|a|the|my)\s+)*(?:(?:call\s?back|phone|mobile|handset|కాల్\s?బ్యాక్|కాల్‌బ్యాక్|कॉल\s?बैक)\s+)?(?:demo|డెమో|डेमो)(?:\s+(?:please|start|చేయండి|करो))?$/iu;
const yes = /^(?:yes(?: please)?|confirm|call me back|అవును|సరే|हाँ|हां|ठीक है)$/iu;
const heard = /^(?:received|i received it|got it|confirmed|అందింది|వచ్చింది|मिल गया|मिला)$/iu;
const messages = {
  en: ["Shall I call this same number once in one minute? Say yes or no.", "Hang up now. I will try once in a minute. Your private demo code is", "Nothing scheduled.", "This is your requested Trunk Call reminder. Say received to acknowledge.", "Thank you. Check the receipt after you hang up."],
  te: ["ఒక నిమిషం తర్వాత ఇదే నంబరుకు ఒక్కసారి కాల్ చేయనా? అవును లేదా కాదు అనండి.", "ఇప్పుడు పెట్టేయండి. ఒక నిమిషం తర్వాత ఒక్కసారి కాల్ చేస్తాను. మీ డెమో కోడ్", "కాల్ ఏర్పాటు చేయలేదు.", "మీరు కోరిన ట్రంక్ కాల్ రిమైండర్. అందింది అని చెప్పండి.", "ధన్యవాదాలు. కాల్ ముగిసిన తర్వాత రసీదు చూడండి."],
  hi: ["एक मिनट बाद इसी नंबर पर एक बार कॉल करूँ? हाँ या ना कहें।", "अब फ़ोन रख दें। एक मिनट बाद एक बार कॉल करूँगा। आपका डेमो कोड है", "कॉल तय नहीं हुई।", "यह आपका ट्रंक कॉल रिमाइंडर है। मिल गया कहें।", "धन्यवाद। कॉल के बाद रसीद देखें।"]
} as const;
export const demoWords = (lang: string) => lang === "te" ? messages.te : lang === "hi" ? messages.hi : messages.en;
export const isDemo = (words:string) => demo.test(clean(words));
const clean = (s:string) => s.trim().replace(/[.!?।]+$/u,"").replace(/\s+/g," ");
export const acknowledged = (text:string) => heard.test(clean(text));

/** Handset only. The web receipt cannot request a call or supply a destination. */
export class HandsetTrials {
  private trials = new Map<string, Trial>();
  private started = new Map<string,number>();
  private now:()=>number;
  constructor(now=Date.now){this.now=now}
  private prune(){
    for(const [key,t] of this.trials) if(t.expires<=this.now()) {
      this.trials.delete(key);
    }
    for(const [id,until] of this.started) if(until<=this.now()) this.started.delete(id);
  }
  private mark(t:Trial,state:Stage){
    if(t.steps.at(-1)?.state!==state)t.steps.push({state,at:this.now()});
  }
  handles(id:string){this.prune();return this.started.has(id)}
  turn(id:string,caller:string|null,language:string,words:string,available:boolean,keeper:Keeper):PhoneReply|null{
    this.prune();
    const text=clean(words), phrases=demoWords(language);
    let t=[...this.trials.values()].find(v=>v.interaction===id);
    if (!t && !isDemo(words)) return null;
    // A rejected or declined demo is never a missed-call request.
    if(this.started.size>=2000)this.started.delete(this.started.keys().next().value!);
    this.started.set(id,this.now()+30*minute);
    const end=(say:string):PhoneReply=>({say,status:"ended"});
    if(!caller || !available || (t && t.caller!==caller)) return end("I cannot schedule a phone demo here. You can try the free browser reminder.");
    if(!t){
      if(this.trials.size>=200 || [...this.trials.values()].some(v=>v.caller===caller && (v.watch || v.steps.at(-1)?.state==="confirm")))
        return end("One demo per number every fifteen minutes. Please try later.");
      let code=String(randomInt(10_000_000,100_000_000));
      while(this.trials.has(code))code=String(randomInt(10_000_000,100_000_000));
      t={interaction:id,caller,expires:this.now()+2*minute,code,steps:[]};
      this.trials.set(code,t);this.mark(t,"confirm");
      return {say:phrases[0],status:"listening"};
    }
    if(t.watch || t.steps.at(-1)?.state!=="confirm") return end(t.watch?"Your demo is already scheduled.":phrases[2]);
    if(!yes.test(text)){this.mark(t,"cancelled");return end(phrases[2])}
    const due=this.now()+minute;
    const job=keeper.add({owner:{kind:"phone",id:caller},language,kind:"reminder",about:"One-time handset demonstration",nextAt:due,endsAt:due+90_000,deadline:due+90_000,handsetTrial:true});
    if(!job){this.mark(t,"unavailable");return end(phrases[2])}
    t.watch=job.id;t.due=due;t.expires=this.now()+15*minute;
    this.mark(t,"scheduled");
    const digits=t.code.split("").join(", ");
    return end(phrases[1]+" "+digits+". "+digits+".");
  }
  // A number can receive our demo and place a different call at the same time.
  // Keep only a pending interaction ID until the outbound report identifies it.
  noteReply(interaction:string,caller:string,keeper:Keeper){
    this.prune();
    const t=[...this.trials.values()].find(v=>v.watch && v.caller===caller);
    if(!t?.watch || !interaction || interaction===t.interaction)return false;
    const w=keeper.trial(t.watch,{kind:"phone",id:caller});
    if(w?.state!=="ringing" || w.trialStarted===undefined || w.trialOutcome)return false;
    t.heardOn ??= new Set();
    if(t.heardOn.size<8)t.heardOn.add(interaction);
    this.started.set(interaction,t.expires);
    return true;
  }
  heardOn(watch:string,caller:string,interaction:string){
    this.prune();
    return !!interaction && [...this.trials.values()].some(t=>t.watch===watch && t.caller===caller && t.heardOn?.has(interaction));
  }
  hasDemo(caller:string){
    this.prune();
    return [...this.trials.values()].some(t=>t.caller===caller && !!t.watch);
  }
  status(code:string,keeper:Keeper){
    this.prune();
    const t=this.trials.get(code);
    if(!t?.watch)return null;
    const w=keeper.trial(t.watch,{kind:"phone",id:t.caller});
    // Build the timeline from events, even if the page was first opened after the call.
    const steps=t.steps.filter(x=>x.state!=="confirm").map(x=>({...x}));
    const at=w?.events?.at(-1)?.at ?? t.due!;
    if(w?.trialSentAt!==undefined)steps.push({state:"sent",at:w.trialSentAt});
    if(w?.trialOutcome)steps.push({state:w.trialOutcome,at});
    else if(w?.state==="cancelled")steps.push({state:"cancelled",at});
    else if(!w || w.state==="ended" || (w.deadline && w.deadline<=this.now())){
      if(w?.rings)steps.push({state:"unconfirmed",at:w.deadline ?? at});
      else steps.push({state:"unavailable",at});
    }
    return {due:t.due,expires:t.expires,steps};
  }
}
