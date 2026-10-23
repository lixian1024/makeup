const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const mp = path.join(root, "miniprogram");
const config = JSON.parse(fs.readFileSync(path.join(mp, "app.json")));
const project = JSON.parse(
  fs.readFileSync(path.join(root, "project.config.json")),
);
const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
const files = walk(mp);
for (const page of config.pages)
  for (const ext of ["js", "json", "wxml", "wxss"]) {
    if (!fs.existsSync(path.join(mp, page + "." + ext)))
      throw new Error("Missing page: " + page + "." + ext);
  }
for (const p of [
  ...files,
  ...walk(path.join(root, "cloudfunctions/beautyV3")),
  ...walk(path.join(root, "cloudfunctions/appData")),
]) {
  if (p.endsWith(".json")) JSON.parse(fs.readFileSync(p));
  if (p.endsWith(".js")) {
    const r = spawnSync(process.execPath, ["--check", p], { encoding: "utf8" });
    if (r.status) throw new Error(r.stderr);
  }
}
const ignored = new Set(
  (project.packOptions?.ignore || [])
    .filter((x) => x.type === "file")
    .map((x) => x.value),
);
const packed = files.filter(
  (p) =>
    !ignored.has(path.relative(mp, p)) &&
    !path.basename(p).startsWith("project."),
);
const bytes = packed.reduce((sum, p) => sum + fs.statSync(p).size, 0);
if (bytes > 2 * 1024 * 1024)
  throw new Error("Main package exceeds 2 MiB: " + bytes);
for (const p of files.filter((p) => /\.(wxml|js)$/.test(p))) {
  const source = fs.readFileSync(p, "utf8");
  for (const match of source.matchAll(
    /["'](\/assets\/[^"'{}]+\.(?:png|jpe?g|webp|svg))["']/g,
  )) {
    const asset = match[1].slice(1);
    if (!fs.existsSync(path.join(mp, asset)) || ignored.has(asset))
      throw new Error("Unavailable asset " + asset + " in " + p);
  }
}
console.log(
  `Routes / JSON / JavaScript / assets OK; package source ${(bytes / 1024).toFixed(0)} KiB (${packed.length} files).`,
);
const bin =
  "/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec";
if (!fs.existsSync(bin)) {
  console.log("WeChat compiler unavailable on this host; compile in DevTools.");
  process.exit(0);
}
for (const [ext, tool] of [
  ["wxml", "wcc"],
  ["wxss", "wcsc"],
]) {
  const inputs = files
    .filter((p) => p.endsWith("." + ext))
    .map((p) => path.relative(mp, p));
  const result = spawnSync(
    path.join(bin, tool),
    ["-o", path.join(os.tmpdir(), "makeup-v3-" + ext + ".js"), ...inputs],
    { cwd: mp, encoding: "utf8" },
  );
  if (result.status !== 0)
    throw new Error(result.stderr || result.stdout || tool + " failed");
  console.log(`${tool}: ${inputs.length} files compiled.`);
}
