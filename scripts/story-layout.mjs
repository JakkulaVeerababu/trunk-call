const keys = "123456789*0#"
  .split("")
  .map((c) => "<i>" + c + "</i>")
  .join("");
const ticket = (title, a, b, c) =>
  '<div class="ticket"><small>' + title + "</small><h2>" + a + "</h2><p>" + b + "</p><strong>" + c + "</strong></div>";
const telephone = (label, text) =>
  '<div class="mobile"><div class="grille"></div><div class="lcd"><small>' +
  label +
  "</small>" +
  text +
  '</div><div class="bar"><b>Call</b><b>End</b></div><div class="keys">' +
  keys +
  "</div></div>";
const rows = (items) =>
  '<div class="rows">' +
  items.map(([name, value]) => "<div><span>" + name + "</span><b>" + value + "</b></div>").join("") +
  "</div>";
const caption = (a, b, c) => '<div class="copy"><small>' + a + "</small><h1>" + b + "</h1><p>" + c + "</p></div>";
const image = (imgs, k, cls = "") => '<div class="shot ' + cls + '"><img alt="" src="' + imgs[k] + '"></div>';
export function layout(id, n, chapter, imgs) {
  const yellow = ["intro", "crop", "net", "end", "replay"].includes(id);
  const dark = ["dial", "telugu", "gate", "ringing", "flags"].includes(id);
  const text = {
    intro: caption("A voice connection is enough", "Trunk Call", "The whole internet, one phone call away."),
    dial: caption(
      "01 / Pick up",
      "Speaks your<br>language.",
      "The caller only needs a phone signal. The operator uses the internet on the server.",
    ),
    replay: caption("Saved browser replay", "Hyderabad<br>to Tambaram", "25 Dec 2026"),
    telugu: caption("Telugu dub by Sarvam", "సాయంత్రం<br>ఆరు గంటలకు", "Six in the evening from Hyderabad Deccan."),
    voice: caption(
      "Inside a web call",
      "From voice<br>to evidence.",
      "The operator checks page text against the proposed answer before reading it back.",
    ),
    crop: caption(
      "Market comparison",
      "500 kg of<br>tomatoes.",
      "Where would a farmer take home more after transport and commission?",
    ),
    cost: caption(
      "Example inputs",
      "Two trips.<br>Two costs.",
      "The caller supplies the travel cost and commission for each market. Even a zero needs confirmation.",
    ),
    gate: caption(
      "Illustrative test quotes",
      "Can we<br>compare?",
      "A mismatch stops the comparison. The operator needs both sources to agree on the basis for the price.",
    ),
    calc: caption(
      "Chittoor / Test case",
      "₹16,500<br>gross",
      "The same grade of tomatoes at a modal price of ₹3,300 per quintal. Five quintals make up the load.",
    ),
    net: caption(
      "Test result / 500 kg",
      "₹1,370<br>more",
      "Chittoor leads in this example. Actual sale prices and other expenses can change the result.",
    ),
    later: caption(
      "Stay on the line?",
      "Hang up<br>when ready.",
      "With phone callbacks enabled, the operator can finish an eligible public lookup and call back.",
    ),
    scheduled: caption(
      "Browser test / 01",
      "Scheduled.",
      "We selected “Ring me in 1 min” on the web keypad and reloaded the page. The reminder is still here.",
    ),
    ringing: caption(
      "Browser test / 02",
      "It rings.",
      "The waiting time is shortened here. This is a browser reminder, recorded locally.",
    ),
    answer: caption(
      "Browser test / 03",
      "Delivered.",
      "We answered. The reminder is still open until we choose what happens next.",
    ),
    completed: caption("Browser test / 04", "Completed.", "We chose “Mark done”. The task moved into history."),
    report: caption(
      "25 Dec 2026 / Synthetic speech",
      "110 calls.<br>11 languages.",
      "Look up a recorded answer by language or task. Read the source and see how long the reply took.",
    ),
    flags: caption(
      "A second review",
      "Six price<br>flags.",
      "The original grades are preserved. Compare the market column with the retail range in the saved source.",
    ),
    end: caption(
      "Try it yourself",
      "Trunk Call",
      "On the web keypad, choose<br>“Ring me in 1 min”. Keep the tab open.",
    ),
  }[id];
  const art = {
    intro: telephone("CONNECTED", "నమస్తే!<br>How can I help?"),
    dial: telephone("11 LANGUAGES", "हिन्दी&nbsp; · తెలుగు<br>தமிழ்&nbsp; · English"),
    telugu: ticket(
      "25 DEC 2026 &nbsp; / &nbsp; ARCHIVE",
      "12760",
      "Charminar Express<br>Hyderabad Deccan → Tambaram",
      "18:00 &nbsp; · &nbsp; Platform 5",
    ),
    voice: rows([
      ["Listen", "Saaras"],
      ["Plan", "Sarvam 105B"],
      ["Check", "Prism"],
      ["Speak", "Bulbul"],
    ]),
    crop: ticket(
      "TEST CASE &nbsp; / &nbsp; TOMATOES",
      "5 quintals",
      "Madanapalle &nbsp; or &nbsp; Chittoor",
      "Andhra Pradesh",
    ),
    cost: image(imgs, "mandi", "form"),
    gate: rows([
      ["Crop", "Tomato"],
      ["Grade", "Red · FAQ"],
      ["Unit", "₹ / quintal"],
      ["Both dates", "25 Dec 2026"],
    ]),
    calc: rows([
      ["Gross", "₹16,500"],
      ["Transport", "− ₹1,400"],
      ["Fee · 2%", "− ₹330"],
      ["Estimated net", "₹14,770"],
    ]),
    net: rows([
      ["Chittoor", "₹14,770"],
      ["Madanapalle", "₹13,400"],
      ["Difference", "+ ₹1,370"],
    ]),
    later: telephone("TRUNK CALL", "Call me when<br>you find out."),
    scheduled: image(imgs, "scheduled", "task"),
    ringing: image(imgs, "ringing", "handset"),
    answer: image(imgs, "answer", "task"),
    completed: image(imgs, "completed", "task"),
    report: image(imgs, "report", "report"),
    flags: ticket(
      "SAVED HINDI TEST &nbsp; / &nbsp; BRINJAL",
      "₹32 per kg",
      "Market price from the source<br>Uttar Pradesh · 25 Dec 2026",
      "Retail range · ₹35 to ₹42",
    ),
    end: telephone("WEB KEYPAD", "Ring me<br>in 1 min"),
  }[id];
  const sub =
    id === "telugu"
      ? "Saved replay  /  etrain.info  /  Check the timetable again before travelling"
      : ["crop", "cost", "gate", "calc", "net"].includes(id)
        ? "Test data  /  Prices shown are illustrative"
        : ["scheduled", "ringing", "answer", "completed"].includes(id)
          ? "Recorded browser reminder  /  No handset call"
          : id === "later"
            ? "Phone feature  /  Requires a configured outbound line"
            : id === "report" || id === "flags"
              ? "Saved evaluation  /  Original grades and audit in the report card"
              : id === "end"
                ? "Sarvam Year-End Hackathon  /  Stop Procrastinating"
                : "Trunk Call  /  Voice operator  /  11 languages";
  return `<!doctype html><meta charset="utf-8">
<style>
*{box-sizing:border-box}body{margin:0;overflow:hidden;font-family:Arial,"Nirmala UI";color:${dark ? "#fffbee" : "#092654"}}main{position:relative;width:1280px;height:720px;overflow:hidden;isolation:isolate;background:${dark ? "#0a2553" : yellow ? "#ffce26" : "#fffaf0"}}
header,footer{position:absolute;left:60px;right:60px;display:flex;align-items:center;justify-content:space-between;font-size:22px}
header{top:26px;border-bottom:2px solid currentcolor;padding-bottom:14px}header b{font:700 32px/1 Arial;letter-spacing:-1.6px;color:${dark ? "#ffce26" : "#be2920"}}header span,footer,small{font-family:"Bahnschrift",Arial;font-weight:600;letter-spacing:1px}
footer{bottom:42px;font-size:16px;text-transform:uppercase}
section{position:absolute;left:62px;top:76px;right:56px;bottom:68px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}
.copy{padding-right:42px}small{font-size:21px;text-transform:uppercase;letter-spacing:2px;color:${dark ? "#ffce26" : "#b3281e"}}
h1{font:normal ${id === "telugu" ? "76px/1.3 'Nirmala UI'" : id === "report" || id === "answer" || id === "completed" || id === "scheduled" ? "90px/.99 Impact,'Arial Black'" : "104px/.99 Impact,'Arial Black'"};margin:22px 0;letter-spacing:.2px}
p{font:500 29px/1.34 "Bahnschrift",Arial;margin:0}
.art{position:relative;display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;align-items:center;height:515px}
.art::before{content:"";z-index:-1;position:absolute;width:650px;height:535px;opacity:.35;background:radial-gradient(circle,currentcolor 1.6px,transparent 1.9px) 0 0 / 12px 12px;mask-image:radial-gradient(ellipse,black 30%,transparent 72%)}
.mobile{width:286px;background:#153f74;transform:rotate(6deg);border:5px solid #081b3a;box-shadow:0 12px #081b3a,8px 22px 0 #04193925,inset 0 5px 2px #37629e;padding:23px;border-radius:45px}
.grille{height:8px;background:#081b3a;border-radius:8px;width:86px;margin:0 auto 19px}
.lcd{color:#112936;font:700 24px/1.25 Arial,"Nirmala UI";background:#d6e9aa;padding:13px 13px 14px;border:4px solid #081b3a;border-radius:14px;box-shadow:inset 0 6px 12px #48661b44}
.lcd small{color:#263f2f;font:700 14px/1.4 Consolas;letter-spacing:1px;display:block;margin-bottom:5px}
.bar,.keys{display:grid;gap:8px;grid-template-columns:repeat(3,1fr)}.bar{grid-template-columns:1fr 1fr;margin:16px 0 12px}
.bar b,.keys i{text-align:center;padding:8px;background:#f4f4ec;color:#102747;font:700 23px/1 Arial;border-radius:10px;box-shadow:0 4px #0a2253}
.keys i:nth-child(2){background:#ffcd0b}.bar b{color:white;background:#007347;font-size:18px}.bar b+b{background:#b8251b}
.rows,.ticket,.shot{width:95%;background:#fffef7;color:#0a2553;border:2px solid #0a2553;border-radius:20px;box-shadow:8px 10px 0 #091b3a;overflow:hidden}
.rows div{display:flex;align-items:center;justify-content:space-between;padding:24px;border-bottom:2px dotted #a8aa9d;font-size:26px}.rows div:last-child{background:#143871;color:white;border-bottom:0}.rows b{font:700 31px 'Bahnschrift',Arial}
.ticket{padding:38px;transform:rotate(-3deg)}.ticket small{color:#b82e23;font-size:18px}.ticket h2{margin:24px 0 10px;font:66px/1 Impact,'Arial Black'} .ticket strong{display:block;border-top:3px dashed #a7aca8;margin-top:30px;padding-top:24px;font-size:30px}
.shot{line-height:0}.shot img{width:100%}.form,.handset{width:auto;height:496px}.form img{height:100%;width:auto}.report{width:107%;transform:translateX(-1%)}.task{width:104%;height:308px;transform:translateX(-1%)}.task img{width:211.5%;transform:translate(-27%,-58%)}.handset{width:261px;background:#ffd30a;box-shadow:6px 11px #061633}.handset img{width:auto;height:663px;transform:translate(-2%,-13.6%)}
code{font:700 16px Consolas}
</style><main><header><b>Trunk Call</b><span>0${n} &nbsp; / &nbsp; ${chapter}</span></header>
<section>${text}<div class="art">${art}</div></section><footer>${sub}<code>0${n} &nbsp;/&nbsp; 05</code></footer></main>`;
}
