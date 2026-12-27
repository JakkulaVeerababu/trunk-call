const $=id=>document.getElementById(id);
const observations=[];
const keys=["channel","language","task","result","ring","seconds","checked","audibleSeconds","confirmation","dropStage"];
const filtered=()=>observations.filter(r=>r.channel===$("filter").value);
let started,interval;
const elapsed=()=>Math.min(86400,Math.max(0,(performance.now()-started)/1000)).toFixed(1);
function clockState(){
  const running=started!==undefined;
  $("start-clock").disabled=running||!$("consent").checked||!!$("seconds").value||!!$("audibleSeconds").value;
  $("mark-audio").disabled=!running||!!$("audibleSeconds").value;
  $("mark-useful").disabled=!running;
  $("reset-clock").disabled=!running&&!$("seconds").value&&!$("audibleSeconds").value;
  $("seconds").readOnly=$("audibleSeconds").readOnly=running;
  $("timing").textContent=!$("consent").checked?"Obtain consent to enable the timer.":
    [$("audibleSeconds").value&&"First audio "+$("audibleSeconds").value+" s",
     $("seconds").value&&"Answer "+$("seconds").value+" s"].filter(Boolean).join(" · ")||
      (running?"Listening for first audio.":"Ready when the question ends.");
}
function resetClock(){
  clearInterval(interval); started=undefined;
  $("seconds").value=$("audibleSeconds").value="";
  $("clock").value="0.0 s";
  clockState();
}
$("consent").onchange=()=> $("consent").checked?clockState():resetClock();
$("reset-clock").onclick=resetClock;
$("seconds").oninput=$("audibleSeconds").oninput=clockState;
$("start-clock").onclick=()=>{
  started=performance.now();
  interval=setInterval(()=>{$("clock").value=elapsed()+" s";},100);
  clockState();
};
$("mark-audio").onclick=()=>{
  $("audibleSeconds").value=elapsed();
  clockState();
};
$("mark-useful").onclick=()=>{
  $("seconds").value=elapsed();
  if(!$("audibleSeconds").value)$("audibleSeconds").value=$("seconds").value;
  $("clock").value=$("seconds").value+" s";
  clearInterval(interval);started=undefined;
  clockState();
};
$("result").onchange=()=>{
  $("dropStage").disabled=$("result").value!=="Disconnected";
  if($("dropStage").disabled)$("dropStage").selectedIndex=0;
};
function receiptState(){
  $("receipt-verified").checked=false;
  $("receipt-check").hidden=$("receipt").value==="";
  $("receipt-verified").required=!$("receipt-check").hidden;
}
$("receipt").oninput=receiptState;
function render(){
  const rows=filtered();
  const waits=rows.filter(r=>r.seconds!==""&&["Independent","With help","Incorrect"].includes(r.result)).map(r=>Number(r.seconds)).sort((a,b)=>a-b);
  const count=(key,v)=>rows.filter(row=>row[key]===v).length;
  const acknowledged=count("ring","Acknowledged");
  const answered=count("ring","Answered")+acknowledged;
  const rang=answered+count("ring","Rang, no answer");
  const median=waits.length?((waits[Math.floor((waits.length-1)/2)]+waits[Math.floor(waits.length/2)])/2).toFixed(1)+"s":"—";
  const data=[["Attempts",rows.length],["Independent",count("result","Independent")],["With help",count("result","With help")],["Incorrect",count("result","Incorrect")],["Median wait",median],["Answered rings",rang?answered+"/"+rang:"—"]];
  $("stats").replaceChildren(...data.map(([key,value])=>{
    const el=document.createElement("div"), strong=document.createElement("strong");
    strong.textContent=value;
    el.className="stat thin";el.append(key,strong);return el;
  }));
  $("detail").textContent=waits.length+" timed replies · "+count("result","Unanswered")+" unanswered · "+count("result","Disconnected")+" disconnected · "+count("checked","Conflict")+" source conflicts";
  if(rows.some(row=>row.ring!=="Not requested")) {
    $("detail").textContent+=" · "+count("ring","Scheduled only")+" scheduled only · "+acknowledged+" acknowledged · "+count("ring","Failed")+" failed callbacks";
  }
  const audio=rows.filter(r=>r.audibleSeconds!=="").map(r=>Number(r.audibleSeconds)).sort((a,b)=>a-b);
  const charges=rows.filter(r=>r.receiptPaise!==null);
  const confirmed=count("confirmation","Confirmed"), asked=confirmed+count("confirmation","Not confirmed");
  if(audio.length)$("detail").textContent+=" · Median first audio "+((audio[(audio.length-1)>>1]+audio[audio.length>>1])/2).toFixed(1)+" s ("+audio.length+" timed)";
  if(asked)$("detail").textContent+=" · "+confirmed+"/"+asked+" confirmed completion";
  if(count("result","Disconnected")) $("detail").textContent+=" · "+count("dropStage","Before audio")+" dropped before audio";
  if(charges.length)$("detail").textContent+=" · ₹"+(charges.reduce((sum,row)=>sum+row.receiptPaise,0)/100/charges.length).toFixed(2)+" average across "+charges.length+" receipted tasks";
  $("download").disabled=$("undo").disabled=!rows.length;
  $("review-export").disabled=!rows.some(row=>row.publicConsent);
}
$("trial").onsubmit=e=>{
  e.preventDefault();
  const row=Object.fromEntries(keys.map(key=>[key,$(key).value]));
  for(const k of ["seconds","audibleSeconds"])if(row[k]!=="")row[k]=String(Number(row[k]));
  row.receiptPaise=$("receipt").value!==""&&$("receipt-verified").checked&&row.channel!=="Free practice"?
    Math.round(Number($("receipt").value)*100):null;
  const success=["Independent","With help"].includes(row.result);
  if((row.confirmation==="Confirmed"&&!success)||(row.confirmation==="Not confirmed"&&success)){
    $("message").textContent="Check the result against what the participant confirmed.";return;
  }
  if(row.seconds!==""&&(!success&&row.result!=="Incorrect"||Number(row.audibleSeconds)>Number(row.seconds))){
    $("message").textContent="An answer needs a completed or incorrect reply. First audio must come before or with it.";return;
  }
  if((row.dropStage==="Before audio"&&row.audibleSeconds!=="")||
     (row.dropStage==="Before callback"&&row.ring==="Not requested")||
     (row.dropStage==="During callback"&&!["Answered","Acknowledged"].includes(row.ring))){
    $("message").textContent="Check the disconnection stage against the recorded audio and callback.";return;
  }
  if(row.checked==="Conflict"&&["Independent","With help"].includes(row.result)) {
    $("message").textContent="Check the conflicting answer before counting a success.";return;
  }
  observations.push(row);
  row.publicConsent=$("public-consent").checked && row.channel!=="Free practice";
  $("public-consent").checked=false;
  $("filter").value=row.channel;
  $("message").textContent="Recorded "+row.channel+" · "+row.task+" · "+row.result+".";
  $("consent").checked=false;$("result").value="";$("checked").selectedIndex=0;$("ring").selectedIndex=0;$("seconds").value="";
  $("confirmation").selectedIndex=0;$("result").onchange();
  $("receipt").value="";receiptState();resetClock();
  render();
};
$("filter").onchange=render;
$("channel").onchange=()=>{
  $("public-consent").checked=false;
  $("public-consent").disabled=$("channel").value==="Free practice";
  $("receipt").value="";$("receipt").disabled=$("public-consent").disabled;
  receiptState();resetClock();
};
$("review-export").onclick=()=>{
  const rows=filtered().filter(row=>row.publicConsent);
  if(!rows.length)return;
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(rows)],{type:"application/json"}));
  a.download="private-trial-review.json";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$("undo").onclick=()=>{
  const last=filtered().at(-1); if(!last)return;
  observations.splice(observations.indexOf(last),1);$("message").textContent="Last observation removed for "+last.channel+".";render();
};
$("download").onclick=()=>{
  const columns=[...keys,"receiptPaise"];
  const csv=[columns,...filtered().map(r=>columns.map(k=>r[k]??""))].map(arr=>arr.map(x=>JSON.stringify(String(x))).join(",")).join("\r\n");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  a.download="trunk-call-"+$("filter").value.toLowerCase().replaceAll(" ","-")+".csv";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
render();
