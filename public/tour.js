// Static example values from test/markets.test.ts. Round half up in paise, as in the live calculation.
const $ = id => document.getElementById(id);
const rupees = new Intl.NumberFormat("en-IN", {style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2});
const money = paise => rupees.format(paise/100);
const round = (n,d) => Number((n + d/2n)/d);

function calculate(suffix, name, price) {
  const grams = Math.round($("kg").valueAsNumber*1000);
  const gross = round(BigInt(price)*BigInt(grams),100000n);
  const fee = round(BigInt(gross)*BigInt(Math.round($("fee-"+suffix).valueAsNumber*100)),10000n);
  const trip = Math.round($("trip-"+suffix).valueAsNumber*100);
  return {suffix, name, gross, fee, trip, net:gross-fee-trip};
}

function render() {
  const valid = $("inputs").checkValidity();
  $("receipt").hidden = $("comparison").hidden = !valid;
  if (!valid) {
    $("ticket-weight").textContent = "—";
    $("lead").textContent = "Check the inputs";
    $("explainer").textContent = "Enter a positive load, a trip cost of zero or more and a commission between 0 and 100 for each market.";
    return;
  }

  const a = calculate("a", "Madanapalle", 280000);
  const b = calculate("b", "Chittoor", 330000);
  const best = a.net > b.net ? a : b;
  const gap = Math.abs(a.net - b.net);
  const weight = $("kg").valueAsNumber.toLocaleString("en-IN") + " kg";
  $("ticket-weight").textContent = weight;
  $("lead").textContent = gap ? best.name + " leads by " + money(gap) : "Both markets are tied";

  // The precise Chittoor fare that erases its advantage, holding the other inputs fixed.
  const tieFare = b.gross - b.fee - a.net;
  $("explainer").textContent = best.net < 0 ? "Both markets show a loss after these charges."
    : !gap ? "You take home the same amount at either market."
    : tieFare < 0 ? "Even a free trip to Chittoor would leave you with less."
    : "The markets tie if the trip to Chittoor costs " + money(tieFare) + ".";

  // Both bars share one scale. Leave room to the left of zero for losses.
  const floor = Math.min(a.net, b.net, 0);
  const span = Math.max(a.gross, b.gross) - floor;
  const percent = value => (value * 100 / span) + "%";
  $("comparison").style.setProperty("--zero", percent(-floor));
  for (const {suffix, gross, trip, fee, net} of [a,b]) {
    $("gross-"+suffix).textContent = money(gross);
    $("trip-total-"+suffix).textContent = money(trip);
    $("commission-"+suffix).textContent = money(fee);
    $("total-"+suffix).textContent = $("net-"+suffix).textContent = money(net);
    const bar = $("bar-"+suffix);
    bar.style.left = percent(Math.min(0, net) - floor);
    bar.style.width = percent(Math.abs(net));
    bar.classList.toggle("loss", net < 0);
    const wins = gap > 0 && best.suffix === suffix;
    $("market-"+suffix).classList.toggle("winner", wins);
    $("total-"+suffix).classList.toggle("winner", wins);
  }
}

$("inputs").oninput = render;
$("inputs").onsubmit = event => event.preventDefault();
$("inputs").onreset = () => requestAnimationFrame(render);
$("change").onclick = () => {
  $("trip-b").value = "3000";
  render();
};
render();
