import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

it.each([
  { api: "17", web: "wait", expected: 17 },
  { api: "wait", web: "23", expected: 23 },
  { api: "0", web: "31", expected: 31 },
  { api: "0", web: "0", expected: 0 },
])("dev は API=$api / 画面=$web の終了を親に伝え、残った子も止める", ({ api, web, expected }) => {
  const root = mkdtempSync(join(tmpdir(), "teiin-dev-"));
  try {
    mkdirSync(join(root, "scripts/worktree"), { recursive: true });
    mkdirSync(join(root, "frontend"));
    copyFileSync(join(REPO_ROOT, "scripts/dev.sh"), join(root, "scripts/dev.sh"));
    writeFileSync(
      join(root, "scripts/worktree/lib.sh"),
      "wt_is_linked() { return 1; }\nwt_db_exists() { return 0; }\n",
    );
    writeFileSync(
      join(root, ".env"),
      "WEB_PORT=5200\nSERVER_PORT=8100\nSPRING_DATASOURCE_URL=jdbc:postgresql://localhost/test\n",
    );
    writeFileSync(join(root, "docker"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const child = (status: string) =>
      status === "wait"
        ? "#!/bin/sh\ntrap 'echo stopped; exit 0' TERM\nwhile :; do sleep 0.1; done\n"
        : `#!/bin/sh\nsleep 0.1\nexit ${status}\n`;
    writeFileSync(join(root, "scripts/gradle.sh"), child(api));
    writeFileSync(join(root, "pnpm"), child(web), { mode: 0o755 });
    const result = spawnSync("bash", ["scripts/dev.sh"], {
      cwd: root,
      encoding: "utf8",
      env: childEnv({ PATH: `${root}:/usr/bin:/bin` }),
      timeout: CHILD_TIMEOUT_MS,
    });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(expected);
    if (api === "wait" || web === "wait") expect(result.stdout).toContain("stopped");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
