const $ = id => document.getElementById(id);
const labels = {
  en: {
    keypad:"Open keypad", language:"Language", eyebrow:"Public schemes · India", title:"Which scheme might fit?",
    privacy:"Check the basics on this device. Keep Aadhaar numbers, bank details and one-time codes private.",
    yes:"Yes", no:"No", unsure:"Unsure", clear:"Reset", picker:"Choose a scheme",
    start:"Check each condition", pass:"A possible match", check:"Check this condition with the office", unknown:"There’s still a detail to confirm",
    caution:"This is a preliminary check. Only the scheme office can decide eligibility.",
    documents:"What to prepare", next:"Where to apply", apply:"Official portal ↗", ask:"Ask on the keypad →",
    handoff:"Only a sample question opens. Your choices stay here. Review it before starting a live call.",
    printed:"Print guide", checked:"Sources reviewed", source:"Official rules ↗", update:"Tenant guidance ↗",
    offline:"Saved for offline use. Links and calls need a connection."
  },
  hi: {
    keypad:"कीपैड खोलें", language:"भाषा", eyebrow:"भारत की सरकारी योजनाएँ", title:"कौन सी योजना आपके लिए हो सकती है?",
    privacy:"जवाब इसी डिवाइस पर रहेंगे। आधार नंबर, बैंक की जानकारी या ओटीपी साझा न करें।",
    yes:"हाँ", no:"नहीं", unsure:"पता नहीं", clear:"फिर से", picker:"योजना चुनें",
    start:"हर शर्त जाँचें", pass:"ये शर्तें मिलती हैं", check:"यह शर्त कार्यालय से जाँचें", unknown:"अभी कुछ जानकारी की पुष्टि बाकी है",
    caution:"यह शुरुआती जाँच है। पात्रता पर अंतिम निर्णय संबंधित विभाग का होगा।",
    documents:"क्या तैयार रखें", next:"कहाँ आवेदन करें", apply:"सरकारी पोर्टल ↗", ask:"कीपैड पर पूछें →",
    handoff:"सिर्फ नमूना सवाल खुलेगा। आपके जवाब यहीं रहेंगे। कॉल से पहले सवाल देख लें।",
    printed:"प्रिंट करें", checked:"स्रोत की जाँच", source:"सरकारी नियम ↗", update:"बटाईदार की जानकारी ↗",
    offline:"गाइड ऑफलाइन उपलब्ध है। लिंक और कॉल के लिए कनेक्शन चाहिए।"
  },
  te: {
    keypad:"కీప్యాడ్ తెరవండి", language:"భాష", eyebrow:"భారత ప్రభుత్వ పథకాలు", title:"మీకు ఏ పథకం వర్తించవచ్చు?",
    privacy:"సమాధానాలు ఈ పరికరంలోనే ఉంటాయి. ఆధార్ నంబర్, బ్యాంకు వివరాలు, ఓటీపీ చెప్పకండి.",
    yes:"అవును", no:"కాదు", unsure:"తెలియదు", clear:"మళ్లీ", picker:"పథకాన్ని ఎంచుకోండి",
    start:"ఒక్కో నిబంధన చూడండి", pass:"ఈ నిబంధనలు సరిపోతున్నాయి", check:"ఈ నిబంధనను కార్యాలయంలో నిర్ధారించుకోండి", unknown:"మరింత సమాచారం నిర్ధారించాలి",
    caution:"ఇది ప్రాథమిక పరిశీలన మాత్రమే. తుది అర్హతను సంబంధిత కార్యాలయం నిర్ణయిస్తుంది.",
    documents:"ఏం సిద్ధం చేయాలి", next:"ఎక్కడ దరఖాస్తు చేయాలి", apply:"అధికారిక పోర్టల్ ↗", ask:"కీప్యాడ్‌లో అడగండి →",
    handoff:"నమూనా ప్రశ్న మాత్రమే తెరుచుకుంటుంది. మీ సమాధానాలు ఇక్కడే ఉంటాయి. కాల్ చేసే ముందు ప్రశ్న చూడండి.",
    printed:"ప్రింట్ చేయండి", checked:"ఆధారాల పరిశీలన", source:"అధికారిక నిబంధనలు ↗", update:"కౌలు రైతుల సమాచారం ↗",
    offline:"ఆఫ్‌లైన్‌లో గైడ్ చూడవచ్చు. లింకులు, కాల్‌లకు కనెక్షన్ అవసరం."
  }
};
const keys = ["kisan","bima","ujjwala"];
const params = new URLSearchParams(location.search);
let lang = Object.hasOwn(labels, params.get("lang")) ? params.get("lang") : "en";
let current = keys.includes(params.get("scheme")) ? params.get("scheme") : "kisan";
let book, cached = false;
const choices = {kisan:[],bima:[],ujjwala:[]};
function outcome() {
  const item = book[current][lang], chosen = choices[current];
  const mismatch = item.answers.findIndex((answer,i)=> chosen[i] && chosen[i] !== "unsure" && answer !== chosen[i]);
  const unresolved = item.answers.findIndex((_,i)=>chosen[i] === "unsure");
  const pending = item.answers.findIndex((_,i)=>!chosen[i]);
  const state = mismatch >= 0 ? "check" : pending >= 0 ? "start" : unresolved >= 0 ? "unknown" : "pass";
  $("outcome").dataset.state=state;
  $("result").textContent=labels[lang][state];
  const q = mismatch >= 0 ? mismatch : state === "unknown" ? unresolved : -1;
  $("detail").textContent=(q >= 0 ? item.questions[q]+" " : "")+item.note;
}
function render() {
  const text=labels[lang], data=book[current], item=data[lang];
  document.documentElement.lang=lang;
  document.title=text.title+" · Trunk Call";
  $("language").value=lang;
  $("language").setAttribute("aria-label",text.language);
  $("picker").setAttribute("aria-label",text.picker);
  $("keypad").href="/keypad.html?lang="+lang;
  for(const key of ["keypad","eyebrow","title","privacy","clear","caution","documents","next","apply","ask","handoff","source","update"]) $(key).textContent=text[key];
  for(const key of ["intro","docs","where"]) $(key).textContent=item[key];
  $("name").textContent=data.name;
  $("print").textContent=text.printed;
  $("apply").href=data.apply;
  $("source").href=data.url;
  if(current==="bima") $("source").textContent=text.source.replace("↗","(2020) ↗");
  $("resource").hidden=!data.resource;
  if(data.resource){
    $("resource").href=data.resource.url;
    $("resource").textContent=data.resource[lang]+" ↗";
  } else $("resource").removeAttribute("href");
  $("update").hidden=!data.update;
  if(data.update) $("update").href=data.update;
  else $("update").removeAttribute("href");
  $("checked").textContent=text.checked+" · "+new Date(book.checked).toLocaleDateString(lang+"-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  $("offline").textContent=cached ? text.offline : "";
  // Never put checklist answers in a request, a draft or browser storage.
  $("ask").href="/keypad.html?lang="+lang+"#draft="+encodeURIComponent(item.draft);
  for(const [i,button] of Array.from($("picker").children).entries()){
    const key=keys[i];
    button.setAttribute("aria-pressed",String(key===current));
    button.lastElementChild.textContent=book[key][lang].label;
  }
  const fields=item.questions.map((q,i)=>{
    const field=document.createElement("fieldset");
    const legend=document.createElement("legend");
    legend.textContent=(i+1)+". "+q;
    const row=document.createElement("div");
    row.className="options";
    for(const option of ["yes","no","unsure"]){
      const label=document.createElement("label");
      const radio=document.createElement("input");
      radio.type="radio";
      radio.autocomplete="off";
      radio.name="condition-"+i;
      radio.value=option;
      radio.checked=choices[current][i]===option;
      radio.onchange=()=>{ choices[current][i]=option; outcome() };
      const span=document.createElement("span");
      span.textContent=text[option];
      label.append(radio,span);
      row.append(label);
    }
    field.append(legend,row);
    return field;
  });
  $("questions").replaceChildren(...fields);
  outcome();
}
async function init(){
  const data=await fetch("/schemes.json");
  if(!data.ok) throw new Error("Scheme guide unavailable");
  book=await data.json();
  for(const id of keys){
    const button=document.createElement("button"), code=document.createElement("small");
    button.type="button";
    button.id=id;
    code.textContent=book[id].name;
    button.append(code,document.createElement("strong"));
    button.onclick=()=>{current=id;render()};
    $("picker").append(button);
  }
  $("language").onchange=()=>{lang=$("language").value;render()};
  $("clear").onclick=()=>{choices[current]=[];render()};
  $("print").onclick=()=>window.print();
  render();
  $("loading").hidden=true;
  $("guide").hidden=$("foot").hidden=false;
  if("serviceWorker" in navigator){
    try {
      await navigator.serviceWorker.register("/schemes.worker.js",{scope:"/schemes.html"});
      await navigator.serviceWorker.ready;
      cached=true;
      $("offline").textContent=labels[lang].offline;
    }catch{ /* Private browsing may disable offline storage. */ }
  }
}
init().catch(()=>{$("loading").textContent="Please reconnect and reload the guide. दोबारा कनेक्ट करें। మళ్లీ కనెక్ట్ అవ్వండి."});
