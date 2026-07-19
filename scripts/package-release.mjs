import { mkdirSync, copyFileSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const distDir = new URL("../dist/release/", import.meta.url);
rmSync(distDir, { force: true, recursive: true });
mkdirSync(distDir, { recursive: true });

for (const asset of ["manifest.json", "styles.css", "main.js"]) {
  copyFileSync(new URL(`../${asset}`, import.meta.url), new URL(`./${asset}`, distDir));
}

const zipName = `${pkg.name}-${pkg.version}.zip`;
const result = spawnSync(
  "zip",
  ["-r", zipName, "manifest.json", "styles.css", "main.js"],
  {
    cwd: distDir,
    stdio: "inherit",
  },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
