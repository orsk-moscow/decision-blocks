import { readFileSync, writeFileSync } from "node:fs";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, value) => {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

const pkg = readJson(new URL("../package.json", import.meta.url));
const manifest = readJson(new URL("../manifest.json", import.meta.url));
const versions = readJson(new URL("../versions.json", import.meta.url));

manifest.version = pkg.version;

versions[pkg.version] = manifest.minAppVersion;

writeJson(new URL("../manifest.json", import.meta.url), manifest);
writeJson(new URL("../versions.json", import.meta.url), versions);
