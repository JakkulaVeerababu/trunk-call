const $=id=>document.getElementById(id);
const observations=[];
const keys=["channel","language","task","result","ring","seconds","checked"];
const filtered=()=>observations.filter(r=>r.channel===$("filter").value);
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
  $("download").disabled=$("undo").disabled=!rows.length;
  $("review-export").disabled=!rows.some(row=>row.publicConsent);
}
$("trial").onsubmit=e=>{
  e.preventDefault();
  const row=Object.fromEntries(keys.map(key=>[key,$(key).value]));
  if(row.seconds!=="")row.seconds=String(Number(row.seconds));
  if(row.checked==="Conflict"&&["Independent","With help"].includes(row.result)) {
    $("message").textContent="Check the conflicting answer before counting a success.";return;
  }
  observations.push(row);
  row.publicConsent=$("public-consent").checked && row.channel!=="Free practice";
  $("public-consent").checked=false;
  $("filter").value=row.channel;
  $("message").textContent="Recorded "+row.channel+" · "+row.task+" · "+row.result+".";
  $("consent").checked=false;$("result").value="";$("checked").selectedIndex=0;$("ring").selectedIndex=0;$("seconds").value="";
  render();
};
$("filter").onchange=render;
$("channel").onchange=()=>{
  $("public-consent").checked=false;
  $("public-consent").disabled=$("channel").value==="Free practice";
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
  const csv=[keys,...filtered().map(r=>keys.map(k=>r[k]))].map(arr=>arr.map(x=>JSON.stringify(String(x))).join(",")).join("\r\n");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  a.download="trunk-call-"+$("filter").value.toLowerCase().replaceAll(" ","-")+".csv";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
render();
