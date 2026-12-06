import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const typeScriptFixture = resolve(scriptDir, "../src/shared/types/lifecycle-v1.json");
const rustRoot = process.argv[2] ?? resolve(
  scriptDir,
  "../../../../robo-fleet-dora-rs",
);
const rustFixture = resolve(
  rustRoot,
  "robo_rover_lib/tests/fixtures/lifecycle-v1.json",
);
const normalize = (value) => JSON.stringify(JSON.parse(value));
const [typeScriptJson, rustJson] = await Promise.all([
  readFile(typeScriptFixture, "utf8"),
  readFile(rustFixture, "utf8"),
]);
if (normalize(typeScriptJson) !== normalize(rustJson)) {
  throw new Error("lifecycle fixtures diverged between TypeScript and Rust");
}
