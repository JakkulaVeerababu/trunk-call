import { fileURLToPath } from "node:url";
import { stageAgmarknet } from "../src/operator/agmarknet.ts";
import { stageMarketReport } from "../src/operator/stage-market-report.ts";

const key = process.env.DATA_GOV_IN_API_KEY?.trim();
if (!key) {
  console.log("No authorised government key. No request or changes.");
} else {
  try {
    const rows = await stageAgmarknet(key);
    const result = await stageMarketReport(fileURLToPath(new URL("../data/market-review/", import.meta.url)), rows);
    console.log("Official prices staged for review only.", result);
  } catch {
    console.error(
      "Official price refresh failed. Check the export or account privately. Serving the previous reviewed snapshot.",
    );
    process.exitCode = 1;
  }
}
