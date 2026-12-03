import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

function fail(message) {
  throw new Error(message);
}

function parseJson(text, source) {
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("JSONオブジェクトではありません");
    return value;
  } catch (error) {
    fail(`${source} を解析できません: ${error.message}`);
  }
}

// fixed設定とworkspaceを照合し、公開対象の名前とディレクトリを返す。
export async function releaseTargets(root) {
  const changesetConfig = parseJson(
    await readFile(path.join(root, ".changeset/config.json"), "utf8"),
    ".changeset/config.json",
  );
  if (
    !Array.isArray(changesetConfig.fixed) ||
    changesetConfig.fixed.length === 0 ||
    changesetConfig.fixed.some(
      (group) =>
        !Array.isArray(group) ||
        group.length === 0 ||
        group.some((name) => typeof name !== "string" || !name),
    )
  ) {
    fail(".changeset/config.json のfixed設定が不正です");
  }
  const names = changesetConfig.fixed.flat();
  if (new Set(names).size !== names.length) fail("fixed設定に重複したパッケージ名があります");

  const paths = [];
  for (const directory of ["packages", "demos"]) {
    let entries;
    try {
      entries = await readdir(path.join(root, directory), { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) paths.push(`${directory}/${entry.name}/package.json`);
    }
  }
  const packagePaths = new Map();
  for (const relativePath of paths) {
    let manifest;
    try {
      manifest = parseJson(await readFile(path.join(root, relativePath), "utf8"), relativePath);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (typeof manifest.name !== "string" || !manifest.name)
      fail(`${relativePath} にパッケージ名がありません`);
    if (packagePaths.has(manifest.name)) fail(`パッケージ名が重複しています: ${manifest.name}`);
    packagePaths.set(manifest.name, {
      directory: relativePath.slice(0, -"/package.json".length),
      private: manifest.private === true,
    });
  }
  return names.map((name) => {
    const found = packagePaths.get(name);
    if (!found) fail(`fixed対象のパッケージがworkspaceにありません: ${name}`);
    if (found.private) fail(`fixed対象のパッケージはprivateにできません: ${name}`);
    return { name, directory: found.directory };
  });
}
