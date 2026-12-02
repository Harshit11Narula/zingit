import "dotenv/config";
import { runSeed } from "../src/seed.js";

runSeed().catch((e) => {
  console.error(e);
  process.exit(1);
});
