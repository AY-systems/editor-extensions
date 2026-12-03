import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const source = path.dirname(fileURLToPath(import.meta.url));
const packages = [
  ["extension-anchor-link", "@aysys/extension-anchor-link"],
  ["extension-div", "@aysys/extension-div"],
  ["extension-node-tag", "@aysys/extension-node-tag"],
  ["extension-picture", "@aysys/extension-picture"],
];
const run = (cwd, args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "release-check-"));
  const remote = `${root}-remote.git`;
  await mkdir(path.join(root, "scripts/version-management"), { recursive: true });
  await mkdir(path.join(root, "packages"), { recursive: true });
  await cp(
    path.join(source, "release.mjs"),
    path.join(root, "scripts/version-management/release.mjs"),
  );
  await cp(
    path.join(source, "release.test.mjs"),
    path.join(root, "scripts/version-management/release.test.mjs"),
  );
  for (const [dir, name] of packages) {
    await mkdir(path.join(root, "packages", dir), { recursive: true });
    await writeFile(
      path.join(root, "packages", dir, "package.json"),
      JSON.stringify({ name, version: "1.2.3" }),
    );
    await writeFile(
      path.join(root, "packages", dir, "CHANGELOG.md"),
      "# Changelog\n\n## 1.2.3\n\n変更内容\n\n## 1.2.2\n旧版\n",
    );
  }
  run(root, ["init", "-b", "master"]);
  run(root, ["config", "user.name", "Release tests"]);
  run(root, ["config", "user.email", "release@example.invalid"]);
  run(root, ["add", "."]);
  run(root, ["commit", "-m", "release"]);
  execFileSync("git", ["init", "--bare", remote], { stdio: "ignore" });
  run(root, ["remote", "add", "origin", remote]);
  run(root, ["push", "-u", "origin", "master"]);
  run(root, ["tag", "v1.2.3"]);
  run(root, ["push", "origin", "v1.2.3"]);
  const { validate, changelog } = await import(
    pathToFileURL(path.join(root, "scripts/version-management/release.mjs")).href
  );
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(remote, { recursive: true, force: true });
  });
  return { root, remote, validate, changelog };
}

test("タグとパッケージversionを検証し、CHANGELOG節を抽出する", async (t) => {
  const repo = await fixture(t);
  assert.match(await repo.validate("v1.2.3"), /^[0-9a-f]{40}$/);
  const notes = await repo.changelog("v1.2.3");
  assert.match(notes, /### extension-anchor-link/);
  assert.match(notes, /## 1\.2\.3/);
  assert.doesNotMatch(notes, /## 1\.2\.2/);
});

test("不正なタグ形式は拒否する", async (t) => {
  const repo = await fixture(t);
  await assert.rejects(repo.validate("1.2.3"), /vX\.Y\.Z形式/);
});

test("origin/masterの祖先でないタグは拒否する", async (t) => {
  const repo = await fixture(t);
  run(repo.root, ["checkout", "--orphan", "unrelated"]);
  run(repo.root, ["rm", "-rf", "."]);
  await writeFile(path.join(repo.root, "unrelated.txt"), "unrelated\n");
  run(repo.root, ["add", "."]);
  run(repo.root, ["commit", "-m", "unrelated"]);
  run(repo.root, ["tag", "-f", "v1.2.3"]);
  await assert.rejects(repo.validate("v1.2.3"), /祖先ではありません/);
});

test("対象パッケージのversion不一致は拒否する", async (t) => {
  const repo = await fixture(t);
  await writeFile(
    path.join(repo.root, "packages/extension-div/package.json"),
    JSON.stringify({ name: "@aysys/extension-div", version: "1.2.4" }),
  );
  await assert.rejects(repo.validate("v1.2.3"), /versionがタグと一致しません/);
});

test("対象パッケージのname不一致は拒否する", async (t) => {
  const repo = await fixture(t);
  await writeFile(
    path.join(repo.root, "packages/extension-div/package.json"),
    JSON.stringify({ name: "@fixture/extension-div", version: "1.2.3" }),
  );
  await assert.rejects(repo.validate("v1.2.3"), /nameがfixed設定の期待値と一致しません/);
});
