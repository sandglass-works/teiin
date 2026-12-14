/**
 * remove.sh / prune.sh から呼ぶ。Compose の名前だけでは本体や他のリポジトリと区別できない。
 * 停止済みも含め、同名の全コンテナの working_dir が1か所を指すときだけ所有者とする。
 */
import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const project = "com.docker.compose.project";
const filter = ["--filter", `label=${project}`];
const label = `{{json (.Label "${project}")}}`;

function docker(...args: string[]): string[] {
  // Compose の診断には .env の値が混ざり得る。失敗は呼び出し側で操作名とともに知らせる。
  const output = execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
  return output.split("\n").filter(Boolean);
}

function rows(...args: string[]): string[][] {
  return docker(...args).map((line) => {
    const fields: unknown = JSON.parse(line);
    if (!Array.isArray(fields) || !fields.every((value) => typeof value === "string")) throw new Error();
    return fields;
  });
}

interface Project {
  dirs: Set<string>;
  containers: string[];
  images: string[];
  volumes: string[];
}

function inventory(prune: boolean) {
  const projects = new Map<string, Project>();
  function get(name: string) {
    let entry = projects.get(name);
    if (!entry) {
      entry = { dirs: new Set(), containers: [], images: [], volumes: [] };
      projects.set(name, entry);
    }
    return entry;
  }

  const format = `[${label},{{json (.Label "${project}.working_dir")}},{{json .ID}}]`;
  for (const [name, dir, id] of rows("container", "ls", "-a", "--no-trunc", ...filter, "--format", format)) {
    if (!name || dir === undefined || !id) throw new Error();
    get(name).dirs.add(dir);
    get(name).containers.push(id);
  }
  if (!prune) return projects;

  for (const [name, volume] of rows("volume", "ls", ...filter, "--format", `[${label},{{json .Name}}]`)) {
    if (!name || !volume) throw new Error();
    get(name).volumes.push(volume);
  }
  // image ls の表示形式にはラベルが無い。複数のタグが同じ ID を指す場合は1回だけ調べる。
  const ids = new Set(docker("image", "ls", "-aq", "--no-trunc", ...filter));
  if (ids.size) {
    const imageFormat = `[{{json (index .Config.Labels "${project}")}},{{json .Id}}]`;
    for (const [name, id] of rows("image", "inspect", "--format", imageFormat, ...ids)) {
      if (!name || !id) throw new Error();
      get(name).images.push(id);
    }
  }
  return projects;
}

function inHome(home: string, dir: string) {
  // lib.sh が作るのは直下の1階層。.. や似た接頭辞、途中に / を含むラベルは受け付けない。
  return /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(basename(dir)) && join(home, basename(dir)) === dir;
}

function down(name: string) {
  // 本体と共有の compose.yaml は name: teiin。環境変数や既定値に任せず確認済みの名前を渡す。
  const options = ["-p", name, "-f", "compose.yaml", "--profile", "*"];
  docker("compose", ...options, "down", "--rmi", "local", "-v", "--remove-orphans");
}

function pruneProject({ containers, images, volumes }: Project) {
  // compose.yaml はもう無い。共有のベースイメージや別のプロジェクトの資源は指定しない。
  docker("container", "stop", ...containers);
  docker("container", "rm", "-v", ...containers);
  if (images.length) docker("image", "rm", ...images);
  if (volumes.length) docker("volume", "rm", ...volumes);
}

function clean(mode: "remove" | "prune" | "--dry-run", root: string) {
  const remove = mode === "remove";
  const say = (message: string) => console.error(`wt:${remove ? "rm" : "prune"}: ${message}`);
  if (remove) {
    // remove.sh が登録を確認して移動済み。追加の worktree の .git はファイル。
    if (!lstatSync(".git").isFile()) throw new Error();
  } else {
    for (const parent of [dirname(root), root]) {
      if (lstatSync(parent, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error();
    }
  }

  for (const [name, resources] of inventory(!remove)) {
    if (name === "teiin") continue; // worktree で起動した場合も共有。
    const { dirs, containers, images, volumes } = resources;
    if (remove) {
      if (!dirs.has(root)) continue;
    } else if (dirs.size && [...dirs].every((dir) => dir && !inHome(root, dir))) {
      continue; // 本体や別のリポジトリのプロジェクト。
    }
    const [dir] = dirs;
    if (!dir || dirs.size !== 1 || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) {
      const ids = images.map((id) => id.replace(/^sha256:/, "").slice(0, 12));
      say(`残す Docker ${name}（所有者を確認できない） ${[...ids, ...volumes].join(" ")}`);
      continue;
    }
    try {
      if (remove) {
        down(name);
        say(`Docker ${name} を片づけた`);
        continue;
      }
      // リンク切れも「存在する」扱い。アクセス権などで確認できない場合は例外になり削除しない。
      if (!inHome(root, dir) || lstatSync(dir, { throwIfNoEntry: false })) continue;
      const summary = `Docker ${name}（${basename(dir)}・コンテナ ${containers.length}・イメージ ${images.length}・名前付きボリューム ${volumes.length}）`;
      if (mode === "--dry-run") {
        say(`消す予定: ${summary}`);
        continue;
      }
      pruneProject(resources);
      say(`${summary} を片づけた`);
    } catch {
      say(`Docker の分が残った（${name}）`);
      process.exitCode = 1;
    }
  }
}

const [, , mode, home] = process.argv;
try {
  if (mode === "remove") clean(mode, process.cwd());
  else if ((mode === "prune" || mode === "--dry-run") && home) clean(mode, home);
  else throw new Error();
} catch {
  console.error("Docker の分が残った（対象を確認できない）");
  process.exitCode = 1;
}
