// No provider requests. The operator fetches new quotes after the caller reviews and submits a draft.
const $ = id => document.getElementById(id);
const prices = { Tomato:[2800,3300,2850], Onion:[2100,2500,2450], Potato:[1750,1990,2300] };
const crops = {Tomato:["టమాటాలు","टमाटर"],Onion:["ఉల్లిపాయలు","प्याज़"],Potato:["బంగాళాదుంపలు","आलू"]};
const routes = [
  {id:"a", name:"Madanapalle", te:"మదనపల్లె", hi:"मदनपल्ली", district:"Annamayya", trip:600, fee:0},
  {id:"b", name:"Chittoor", te:"చిత్తూరు", hi:"चित्तूर", district:"Chittoor", trip:1400, fee:2},
  {id:"c", name:"Tirupati", te:"తిరుపతి", hi:"तिरुपति", district:"Tirupati", trip:1200, fee:1.5}
];
const input = (name, label, value, max, min=0) =>
  '<label>'+label+'<input id="'+name+'" value="'+value+'" type="number" min="'+min+'" step="0.01" max="'+max+'" inputmode="decimal" required></label>';
// This template contains only static labels and defaults. Visitor edits are read as numbers below.
$("routes").innerHTML=routes.map(({id,name,trip,fee},i)=>
  '<fieldset id="route-'+id+'"><legend>'+name+'</legend><div class="fields">'+
  input("price-"+id,"₹ / quintal",prices.Tomato[i],10000000,0.01)+
  input("trip-"+id,"Trip cost (₹)",trip,10000000)+
  input("fee-"+id,"Fee (%)",fee,100)+
  input("loss-"+id,"Spoilage (%)",0,100)+'</div></fieldset>').join("");
let third=false;
function toggleThird(value){
  third=value;
  $("third").textContent=third?"− Remove Tirupati":"+ Compare Tirupati too";
  $("third").setAttribute("aria-expanded",String(third));
  $("route-c").disabled=$("route-c").hidden=$("market-c").hidden=!third;
  document.querySelectorAll("#receipt tr > :last-child").forEach(cell=>cell.hidden=!third);
  $("receipt").classList.toggle("three",third);
}
const format = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2});
const money = paise => format.format(paise/100);
const round = (n,d) => Number((n + d/2n)/d);
const number = key => $(key).valueAsNumber;
const cents = key => Math.round(number(key)*100);
function calculate(m, overrideLoss) {
  const id=m.id;
  // Same rounding order as the operator. A partial gram is rounded only once.
  const grams=BigInt(Math.round(number("kg")*1000));
  const loss=overrideLoss??cents("loss-"+id), rate=cents("price-"+id), fee=cents("fee-"+id);
  const sold=round(grams*BigInt(10000-loss),10000n);
  const gross=round(BigInt(rate)*BigInt(sold),100000n);
  const commission=round(BigInt(gross)*BigInt(fee),10000n);
  const trip=cents("trip-"+id);
  return {...m, sold, gross, commission, trip, fee, loss, net:gross-commission-trip};
}
// Earliest 0.01% increment where the current leader ties or falls behind.
// Search the actual rounded proceeds so gram and paise ties agree with the receipt.
function breakEven(best,second){
  if(best.net===second.net)return "There’s no cushion. Two or more routes already tie for the best estimate.";
  if(best.net<=0)return "Even the highest estimate doesn't cover all the listed charges with a positive return.";
  if(calculate(best,10000).net>second.net)return best.name+" stays ahead even at 100% spoilage because the other routes have higher losses.";
  let low=best.loss+1, high=10000;
  while(low<high){
    const mid=Math.floor((low+high)/2);
    if(calculate(best,mid).net>second.net)low=mid+1;
    else high=mid;
  }
  return "At "+low/100+"% total spoilage on the "+best.name+" trip, "+second.name+" would pay as much or more if its costs and losses stay the same.";
}
function draw(rows,best,gap){
  const second=rows.filter(m=>m.id!==best.id).sort((x,y)=>y.net-x.net)[0];
  const b=rows[1], rival=rows.filter(m=>m.id!=="b").sort((x,y)=>y.net-x.net)[0];
  const tieFare=b.gross-b.commission-rival.net;
  $("threshold").textContent=breakEven(best,second);
  $("weather").textContent="Ask about rain in "+best.name+" →";
  $("weather").dataset.place=best.id;
  $("ticket-weight").textContent=number("kg").toLocaleString("en-IN")+" kg";
  $("lead").textContent=gap ? best.name+" leads by "+money(gap) : third ? "A tie for first place" : "Both markets are tied";
  $("explainer").textContent=best.net<0 ? "Every route shows a loss after charges."
    : !gap ? rows.filter(m=>m.net===best.net).map(m=>m.name).join(" and ")+" give the same net."
    : tieFare<0 ? "Even a free trip to Chittoor would leave you with less than "+rival.name+"."
    : "Chittoor ties "+rival.name+" at a Chittoor trip cost of "+money(tieFare)+".";
  if (third && gap) $("explainer").textContent="Runner-up is "+second.name+". "+$("explainer").textContent;
  const floor=Math.min(0,...rows.map(m=>m.net));
  const span=Math.max(1,Math.max(...rows.map(m=>m.gross))-floor);
  const percent=value=>(value*100/span)+"%";
  $("comparison").style.setProperty("--zero",percent(-floor));
  for(const {id,sold,gross,trip,commission,net} of rows){
    $("sold-"+id).textContent=(sold/1000).toLocaleString("en-IN");
    $("gross-"+id).textContent=money(gross);
    $("trip-total-"+id).textContent=money(trip);
    $("commission-"+id).textContent=money(commission);
    $("total-"+id).textContent=$("net-"+id).textContent=money(net);
    const bar=$("bar-"+id);
    bar.style.left=percent(Math.min(0,net)-floor);
    bar.style.width=percent(Math.abs(net));
    bar.classList.toggle("loss",net<0);
    for(const el of ["market-","total-"]) $(el+id).classList.toggle("winner",net===best.net);
  }
}
function promptFor(rows,lang){
  const crop=$("crop").value, kg=number("kg");
  if($("question").value==="forecast"){
    const place=routes.find(m=>m.id===$("place").value);
    if(lang==="te")return "రేపు ఆంధ్రప్రదేశ్‌లోని "+place.te+"లో వర్షం పడుతుందా?";
    if(lang==="hi")return "क्या कल आंध्र प्रदेश के "+place.hi+" में बारिश होगी?";
    return "Will it rain tomorrow in "+place.name+", Andhra Pradesh?";
  }
  if(lang==="te")return kg+" కిలోల "+crops[crop][0]+". "+
    rows.map(m=>m.te+" రవాణా ₹"+m.trip/100+", కమీషన్ "+m.fee/100+"%, నష్టం "+m.loss/100+"%").join(". ")+
    ". ఒకే రోజు ఒకే గ్రేడ్ ధరలతో నికర ఆదాయం పోల్చండి.";
  if(lang==="hi")return kg+" किलो "+crops[crop][1]+"। "+
    rows.map(m=>m.hi+" भाड़ा ₹"+m.trip/100+", कमीशन "+m.fee/100+"%, खराबा "+m.loss/100+"%").join("। ")+
    "। एक ही दिन और ग्रेड के भाव से शुद्ध कमाई की तुलना करें।";
  const trips=rows.map(m=>m.name+", "+m.district+", Andhra Pradesh (₹"+m.trip/100+" per trip, "+m.fee/100+"% commission"+
    (m.loss?", "+m.loss/100+"% spoilage":"")+")");
  return "Compare net proceeds for "+kg+" kg of "+crop+" at "+trips.join(" and ")+". Use comparable mandi prices.";
}
function summary(rows,lang){
  const portions=rows.map(m=>{
    const amount=m.net/100;
    if(lang==="te")return m.te+"లో "+amount+" రూపాయలు";
    if(lang==="hi")return m.hi+" में "+amount+" रुपये";
    return m.name+" "+amount+" rupees";
  });
  const start=lang==="te"?"నమూనా నికర ఆదాయం. ":lang==="hi"?"अनुमानित शुद्ध कमाई। ":"Sample net proceeds. ";
  return start+portions.join(", ")+".";
}
let playing=null;
function stop(){
  if(playing) {playing=null;window.speechSynthesis.cancel();}
  $("speak").textContent="Hear estimate";
  $("audio-state").textContent="";
}
$("speak").onclick=()=>{
  if(playing)return stop();
  const synth=window.speechSynthesis;
  const lang=$("lang").value;
  const voices=synth?.getVoices().filter(v=>v.localService&&v.lang.slice(0,2)===lang)??[];
  if(!voices.length){
    $("audio-state").textContent="No offline voice for this language on this device. Choose another language or read the estimate above.";
    return;
  }
  const line=new SpeechSynthesisUtterance($("spoken").textContent);
  line.voice=voices.find(v=>v.lang.toLowerCase()===lang+"-in")??voices[0];
  line.lang=line.voice.lang;
  line.onend=()=>{if(line===playing)stop()};
  line.onerror=()=>{if(line===playing){stop();$("audio-state").textContent="Couldn’t play audio. Read the estimate above."}};
  playing=line;
  $("speak").textContent="Stop reading";
  synth.speak(line);
};
window.addEventListener("pagehide", stop);
function render(){
  stop();
  const valid=$("inputs").checkValidity();
  $("destination").hidden=$("question").value!=="forecast";
  for(const id of ["receipt","comparison","ask","spoken","draft","risk"])$(id).hidden=!valid;
  $("speak").disabled=!valid;
  if(!valid){
    $("ticket-weight").textContent="—";
    $("lead").textContent="Check the inputs";
    $("explainer").textContent="Enter a positive load and price, a non-negative trip cost, and percentages from 0 to 100.";
    $("ask").removeAttribute("href");
    return;
  }
  const rows=routes.slice(0,third?3:2).map(m=>calculate(m));
  const sorted=rows.slice().sort((x,y)=>y.net-x.net);
  draw(rows,sorted[0],sorted[0].net-sorted[1].net);
  const lang=$("lang").value;
  const draft=promptFor(rows,lang);
  $("draft").lang=$("spoken").lang=lang;
  $("draft").textContent=draft;
  $("spoken").textContent=summary(sorted,lang);
  $("ask").href="/keypad.html?lang="+lang+"#draft="+encodeURIComponent(draft);
}
$("inputs").oninput=e=>{
  if(e.target===$("crop")){
    routes.forEach(({id},i)=>$("price-"+id).value=prices[$("crop").value][i]);
    $("produce").textContent=$("crop").selectedOptions[0].textContent.toLowerCase()+"?";
  }
  render();
};
$("inputs").onsubmit=e=>e.preventDefault();
$("inputs").onreset=()=>requestAnimationFrame(()=>{
  toggleThird(false);$("produce").textContent="tomatoes?";$("question").value="prices";render();
});
$("third").onclick=()=>{toggleThird(!third);render()};
$("change").onclick=()=>{$("trip-b").value="3000";render()};
$("rain").onclick=()=>{$("loss-b").value="10";render()};
$("weather").onclick=()=>{
  $("question").value="forecast";
  $("place").value=$("weather").dataset.place;
  render();
  $("ask").focus();
};
for(const id of ["lang","question","place"]) $(id).onchange=render;
toggleThird(false);
render();
