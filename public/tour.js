// Static example values from test/markets.test.ts. Use the same paise and half-up rounding as the live comparison.
const $ = id => document.getElementById(id);
const rupees = new Intl.NumberFormat("en-IN", {style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2});
const money = paise => rupees.format(paise/100);
const round = (n,d) => Number((n + d/2n)/d);
function calculate(suffix,name,price) {
  const grams = Math.round($("kg").valueAsNumber*1000);
  const gross = round(BigInt(price)*BigInt(grams),100000n);
  const fee = round(BigInt(gross)*BigInt(Math.round($("fee-"+suffix).valueAsNumber*100)),10000n);
  const trip = Math.round($("trip-"+suffix).valueAsNumber*100);
  return {name, gross, fee, trip, net:gross-fee-trip};
}
function element(tag, text, cls="") {
  return Object.assign(document.createElement(tag), {textContent:text,className:cls});
}
function render(){
  const out = $("receipt");
  out.replaceChildren();
  if(!$( "inputs" ).checkValidity()) {
    $("lead").textContent="Check the inputs";
    $("explainer").textContent="Enter a positive load, a nonnegative trip cost and a commission between 0 and 100 for each market. Enter 0 if there is no charge.";
    return;
  }
  const a=calculate("a","Madanapalle",280000), b=calculate("b","Chittoor",330000);
  const best=a.net>b.net?a:b, gap=Math.abs(a.net-b.net);
  $("lead").textContent=gap?best.name+" leads by "+money(gap):"Both markets are tied";
  $("explainer").textContent=best.net<0?"Both estimates are negative. The entered costs exceed the proceeds.":gap&&best===a?"Even with a higher price per quintal, Chittoor leaves you with less after charges.":"Estimated proceeds for "+$("kg").valueAsNumber.toLocaleString("en-IN")+" kg after transport and commission.";
  for(const market of [a,b]){
    if(market===b)out.append(element("hr",""));
    out.append(element("h3",market.name));
    for(const [label,amount] of [["Gross",market.gross],["Transport",market.trip],["Commission",market.fee],["Estimated net",market.net]]){
      const row=element("div","","row"), tag=label==="Estimated net"?"strong":"span";
      row.append(element(tag,label),element(tag,money(amount)));
      out.append(row);
    }
  }
}
$("inputs").oninput=render;
$("inputs").onsubmit=e=>e.preventDefault();
$("inputs").onreset=()=>requestAnimationFrame(render);
$("change").onclick=()=>{$("trip-b").value="3000";render();};
render();
