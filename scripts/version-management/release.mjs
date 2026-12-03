import { appendFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const targets = [
  { directory: "extension-anchor-link", name: "@aysys/extension-anchor-link" },
  { directory: "extension-div", name: "@aysys/extension-div" },
  { directory: "extension-node-tag", name: "@aysys/extension-node-tag" },
  { directory: "extension-picture", name: "@aysys/extension-picture" },
];

function fail(message) {
  throw new Error(message);
}
function git(args) {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0)
    fail(
      `Gitコマンドに失敗しました (${args[0]}): ${result.stderr?.trim() || result.error?.message || result.status}`,
    );
  return result.stdout.trim();
}

export async function validate(tag) {
  if (typeof tag !== "string" || !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag))
    fail(`タグ名がvX.Y.Z形式ではありません: ${String(tag)}`);
  const commit = git(["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]);
  const ancestor = spawnSync("git", ["merge-base", "--is-ancestor", commit, "origin/master"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (ancestor.error || ancestor.status !== 0)
    fail(
      `タグがorigin/masterの祖先ではありません: ${ancestor.stderr?.trim() || "コミット関係を確認できません"}`,
    );
  for (const { directory, name } of targets) {
    let manifest;
    try {
      manifest = JSON.parse(
        await readFile(path.join(root, "packages", directory, "package.json"), "utf8"),
      );
    } catch (error) {
      fail(`${directory}/package.jsonを読み込めません: ${error.message}`);
    }
    if (manifest.name !== name) fail(`${directory}のnameがfixed設定の期待値と一致しません`);
    if (`v${manifest.version}` !== tag) fail(`${directory}のversionがタグと一致しません`);
  }
  return commit;
}

export async function changelog(tag) {
  const version = tag.slice(1);
  const escaped = version.replaceAll(".", "\\.");
  const heading = new RegExp(`^##? \\[?${escaped}(?:\\])?(?:$|\\s)`);
  const sections = [];
  for (const { directory } of targets) {
    try {
      const lines = (
        await readFile(path.join(root, "packages", directory, "CHANGELOG.md"), "utf8")
      ).split(/\r?\n/);
      const start = lines.findIndex((line) => heading.test(line));
      if (start < 0) continue;
      let end = start + 1;
      while (end < lines.length && !/^##? /.test(lines[end])) end += 1;
      sections.push(`### ${directory}\n\n${lines.slice(start, end).join("\n").trim()}`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return sections.join("\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const tag = process.env.RELEASE_TAG;
    await validate(tag);
    const notes = await changelog(tag);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `has-notes=${Boolean(notes)}\n`);
      if (notes) {
        const delimiter = `RELEASE_NOTES_${randomUUID()}`;
        appendFileSync(process.env.GITHUB_OUTPUT, `notes<<${delimiter}\n${notes}\n${delimiter}\n`);
      }
    }
  } catch (error) {
    console.error(`リリース検証エラー: ${error.message}`);
    process.exitCode = 1;
  }
}
