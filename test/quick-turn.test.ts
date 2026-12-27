import { test } from "node:test";
import assert from "node:assert/strict";
import { languageById } from "../src/config.ts";
import { Call, type CallEvent } from "../src/call.ts";
import { Keeper } from "../src/watch.ts";
import { namedLanguage, quickTask, quickWords, returnChoice, writtenLanguage } from "../src/operator/quick-turn.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { prepare, answerDeps } from "../src/operator/answer.ts";
import { Routes } from "../src/operator/routes.ts";

const tick = () => new Promise(resolve => setImmediate(resolve));
const departure = "What time does the Godavari Express leave Visakhapatnam?";
const owner = {kind:"phone" as const, id:"test-only"};
const slowLine = () => {
  const events: CallEvent[] = [];
  let stopped = false;
  const keeper = new Keeper({file:null});
  const call = new Call(languageById("en"), e=>events.push(e), {}, undefined, {
    requireCallbackConsent:true, silent:true, owner, keeper,
    answer: { routes:new Routes(null), findTimetable:async (_train,_loader,signal) => new Promise<never>((_,reject) => {
      signal!.addEventListener("abort", () => {stopped=true;reject(signal!.reason)}, {once:true});
    }) },
  });
  call.heard(departure,false);
  return {call, events, keeper, stopped:()=>stopped};
};

test("a confirmed spelling continues even while a second directory search is stalled", {timeout:1500}, async ()=>{
  const queried:string[]=[];
  const place={name:"Chittur",district:"Palakkad",state:"Kerala"};
  const task=await prepare({siteId:"pincodes", goal:"Pin code of Chittur, Palakkad",search:"Chittoor",said:"Chittur"},answerDeps({
    routes:new Routes(null),findPlaces:async name=>{
      queried.push(name);
      return name.toLowerCase()==="chittur"?[place]:new Promise<never>(()=>{});
    }
  }));
  assert.equal(queried.length,2);
  assert.equal(task.places?.[0],place);
});
test("a complete voice command can switch languages, but incidental names cannot",()=>{
  assert.equal(namedLanguage("Please speak in Telugu.")?.id,"te");
  assert.equal(namedLanguage("हिंदी में बोलिए")?.id,"hi");
  assert.equal(namedLanguage("ఇంగ్లీష్ లో చెప్పండి")?.id,"en");
  assert.equal(namedLanguage("Can you look for English classes?"),undefined);
  assert.equal(writtenLanguage("రేపు విశాఖపట్నంలో వర్షం వస్తుందా?",languageById("en"))?.id,"te");
  assert.equal(writtenLanguage("कल दिल्ली में बारिश होगी?",languageById("en"))?.id,"hi");
  assert.equal(writtenLanguage("कल दिल्ली में बारिश होगी?",languageById("mr")),undefined);
  assert.equal(writtenLanguage("How much is it?",languageById("te"))?.id,"en");
});
test("a simple ask goes straight to the checked timetable or forecast and never drops changed dates or requests",()=>{
  const te = quickTask("గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?");
  assert.deepEqual(te?.train,quickTask(departure)?.train);
  assert.deepEqual(te?.train,{train:"Godavari Express",from:"Visakhapatnam",to:""});
  assert.equal(quickTask("When does 12760 leave Hyderabad?")?.train?.train,"12760");
  assert.equal(quickTask("What is the weather in Hyderabad today?")?.search,"Hyderabad");
  assert.equal(quickTask("రేపు చిత్తూరులో వర్షం వస్తుందా?")?.search,"Chittoor");
  assert.equal(quickTask("कल दिल्ली में बारिश होगी?")?.search,"Delhi");
  for (const text of [departure.slice(0,-1)+" tomorrow?", "When does 12760 leave Hyderabad on Sunday?", "Where is 12760 now?", "Call me when 12760 leaves Hyderabad", "Weather in Delhi today and tomorrow", "Weather in Delhi and Pune today"]) assert.equal(quickTask(text),null,text);
});
test("templated speech retains the precise station, schedule, and measured weather",()=>{
  const train = "Charminar Express, train 12760, leaves Hyderabad Decan at 18:00. It runs on Monday, Wednesday, Friday.";
  const answer=quickWords(train,"te","etrain.info");
  for (const part of ["12760","18:00","Hyderabad Decan","సోమవారం","బుధవారం","శుక్రవారం"]) assert.ok(answer?.includes(part));
  assert.equal(quickWords(train+" Unknown.","te","etrain.info"),null);
  assert.equal(quickWords(train,"te","other source"),null);
  const forecast="On Saturday, 26 December, 0.4 mm of rain is expected in New Delhi. The temperature will be between -1 and 23 degrees.";
  assert.match(quickWords(forecast,"hi","Yr, the Norwegian weather service")!,/26 December.*New Delhi.*0.4.*-1.*23/);
});
test("the live turn follows the actual timetable, verifies the row and speaks in Telugu without a planner or wording calls",async t=>{
  const body = ["GODAVARI EXP (12727) VISAKHAPATNAM to HYDERABAD", "Running Days: Daily",
    "1 VSKP VISAKHAPATNAM 0 kms Platform: 1 A D Source (Day 1) 17:21 (Day 1)",
    "2 RJY RAJAHMUNDRY 200 kms Platform: 1 A 20:10 (Day 1) D 20:15 (Day 1)",
    "3 HYB HYDERABAD 810 kms Platform: 4 A D 07:10 (Day 2) Destination (Day 2)"].join("\n");
  const url="https://etrain.info/train/Godavari-Exp-12727/schedule";
  let closed=false,verified=false,opened=0;
  const events:CallEvent[]=[];
  const page={
    goto:async()=>{},fullText:async()=>body,close:async()=>{closed=true},
    observe:async()=>({title:"Schedule",text:body,url,elements:[],screenshot:""}),
  } as unknown as OperatorBrowser;
  const call=new Call(languageById("te"),e=>events.push(e),{
    open:async()=>{opened++;return page;},
    judge:(async()=>{verified=true;return {supported:1,planted:0}}) as Judge,
    think:async()=>assert.fail("a verified departure needs no vision model"),
  },undefined,{silent:true,requireCallbackConsent:true,answer:{routes:new Routes(null),findTimetable:async()=>({url,note:"Schedule"})}});
  t.after(()=>call.end("test"));
  call.heard("గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?",false);
  for(let i=0;i<10 && call.working();i++)await tick();
  assert.ok(closed&&verified);
  assert.ok(events.some(e=>e.type==="operator"&&e.text.includes("17:21")&&e.text.includes("బయలుదేరుతుంది")));
  assert.ok(events.some(e=>e.type==="proof"&&e.url===url&&e.answer.includes("17:21")));
  call.heard("గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?",false);
  for(let i=0;i<10 && call.working();i++)await tick();
  const proofs=events.filter(e=>e.type==="proof");
  assert.equal(proofs.length,2);
  assert.equal(proofs[0]!.checkedAt,proofs[1]!.checkedAt);
  assert.equal(proofs[1]!.steps,0);
  assert.equal(opened,1,"no second trip to the timetable for an immediate repeat");
  assert.ok(!events.some(e=>e.type==="problem"));
});
test("a stop cancels a live task immediately and drops late work without making a callback", async t=>{
  const {call,events,keeper,stopped}=slowLine();
  t.after(()=>call.end("test"));
  await tick();
  assert.ok(call.working());
  call.playback(true);
  call.heard("Stop",true);
  assert.ok(stopped());
  await tick();
  assert.ok(events.some(e=>e.type==="stop_audio"));
  assert.ok(events.some(e=>e.type==="task" && e.stopped));
  assert.equal(events.some(e=>e.type==="proof" || e.type==="problem"),false);
  assert.equal(call.working(),false);
  call.end("hang up");
  assert.equal(keeper.of(owner).length,0);
});
test("hangup, refusal, and an ambiguous yes never schedule a paid callback on public lines",async ()=>{
  for (const text of ["yes","could you call him back?","don't call me back tomorrow","I will wait"]) assert.equal(returnChoice(text),null);
  for (const response of ["","do not call back","don’t call me back","తిరిగి కాల్ చేయకండి","कॉल मत करना"]) {
    const {call,keeper,events}=slowLine();
    await tick();
    if(response)call.heard(response,false);
    call.end("hang up");
    assert.equal(keeper.of(owner).length,0);
    if (response) assert.ok(events.some(e=>e.type==="callback_offer"&&e.state==="declined"));
  }
});
test("explicit callback consent saves the right task once in the latest selected language",async t=>{
  const {call,events,keeper,stopped}=slowLine();
  t.after(()=>call.end("test"));
  await tick();
  call.heard("Speak in Telugu",false);
  assert.equal(stopped(),false);
  call.heard("తిరిగి కాల్ చేయండి",false);
  assert.ok(stopped());
  call.heard("call me back",false);
  call.end("hang up");
  assert.equal(keeper.of(owner).length,1);
  const watch=keeper.of(owner)[0]!;
  assert.equal(watch.language,"te");
  assert.equal(watch.task?.train?.train,"Godavari Express");
  assert.ok(!watch.task?.words && !watch.task?.asides);
  assert.ok(events.some(e=>e.type==="language"&&e.language==="te"));
  assert.ok(events.some(e=>e.type==="callback_offer"&&e.state==="accepted"));
});
test("a language change keeps the last public scheme for the next document question",async t=>{
  const events:CallEvent[]=[];
  const call=new Call(languageById("en"),e=>events.push(e),{},undefined,{silent:true,requireCallbackConsent:true});
  t.after(()=>call.end("test"));
  call.heard("PM-KISAN eligibility",false);
  await tick();
  call.heard("Speak in Telugu",false);
  call.heard("ఏ పత్రాలు కావాలి?",false);
  await tick();
  const proofs=events.filter(e=>e.type==="proof");
  assert.equal(proofs.length,2);
  assert.equal(proofs[0]!.url,proofs[1]!.url);
  assert.ok(/\p{Script=Telugu}/u.test(proofs[1]!.answer));
  assert.ok(!events.some(e=>e.type==="problem"));
});

test("scheme answers use public guides immediately and keep caller IDs out of prompts and replay", async t=>{
  const events:CallEvent[]=[];
  const call=new Call(languageById("en"),e=>events.push(e),{},undefined,{silent:true,requireCallbackConsent:true});
  t.after(()=>call.end("test"));
  call.heard("PM-KISAN status 123456789012",false);
  await tick();
  assert.ok(events.some(e=>e.type==="proof" && e.official && !e.canReplay && e.steps===0));
  assert.ok(events.some(e=>e.type==="task" && e.private));
  assert.ok(events.some(e=>e.type==="operator" && /private/.test(e.text)));
  const messages=(call as unknown as {history:unknown[]}).history;
  assert.ok(!JSON.stringify(messages).includes("123456789012"));
  assert.ok(!JSON.stringify(events.filter(e=>e.type!=="caller")).includes("123456789012"));
});
