import { chmod, cp, mkdir, mkdtemp, rename, rm, writeFile, access } from "node:fs/promises";
import { resolve, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const [service, version] = process.argv.slice(2);
if (
  !["product", "operations", "ledger"].includes(service) ||
  !version ||
  !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(version)
)
  throw new Error("Usage: npm run release -- <product|operations|ledger> <version>");
const root = fileURLToPath(new URL("../", import.meta.url));
const base = resolve(process.env.LUMINAFLOW_RELEASE_DIR || join(root, "releases"), service),
  dest = join(base, version);
await mkdir(base, { recursive: true });
if (
  await access(dest).then(
    () => true,
    () => false,
  )
)
  throw new Error("版本目录已存在：" + dest);
const tmp = await mkdtemp(join(base, ".pack-"));
try {
  const args = ["run", "build:" + service];
  if (service === "ledger") args.push("--", "--outDir", tmp);
  const built = spawnSync("npm", args, {
    cwd: root,
    env: { ...process.env, LUMINAFLOW_RELEASE_BUILD: "1" },
    stdio: "inherit",
  });
  if (built.status !== 0) throw new Error("Build failed: " + service);
  let entry;
  if (service === "ledger") {
    entry = "apps/ledger/src/server.js";
  } else {
    const app = service === "operations" ? "apps/operations" : ".",
      src = join(root, app),
      out = join(tmp, app);
    await cp(join(src, ".next/standalone"), tmp, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (p) => !/^\.env(?:\.|$)/.test(basename(p)),
    });
    await cp(join(src, ".next/static"), join(out, ".next/static"), { recursive: true });
    await cp(join(src, "public"), join(out, "public"), { recursive: true });
    entry = app === "." ? "server.js" : app + "/server.js";
  }
  await access(join(tmp, entry));
  await cp(join(root, "scripts/run-release.cjs"), join(tmp, "start.cjs"));
  await writeFile(join(tmp, "release.json"), JSON.stringify({ service, version, entry }) + "\n");
  await chmod(tmp, 0o755);
  await rename(tmp, dest);
  console.log("Release ready: " + dest);
} finally {
  await rm(tmp, { recursive: true, force: true });
}
