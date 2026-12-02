import "dotenv/config";
import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { runSeed } from "./seed.js";

const port = Number(process.env.PORT) || 4000;
const app = createApp();

// Demo friendly: seed once whenever the database has no users.
// Set AUTO_SEED=false to disable (e.g. a real deployment with its own admin).
if (process.env.AUTO_SEED !== "false") {
  try {
    if ((await prisma.user.count()) === 0) {
      console.log("Empty database detected — running demo seed");
      await runSeed();
    }
  } catch (err) {
    console.error("Auto-seed failed (continuing):", err);
  }
}

app.listen(port, () => {
  console.log(`VoucherX API listening on http://localhost:${port}`);
});
