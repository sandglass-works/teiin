import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

it.each([
  { api: "ready", sql: 0, expected: 0 },
  { api: "ready", sql: 3, expected: 3 },
  { api: "offline", sql: 0, expected: 1 },
])("Compose の seed は API=$api / SQL=$sql の結果を終了コードに反映する", ({ api, sql, expected }) => {
  const root = mkdtempSync(join(tmpdir(), "teiin-seed-"));
  try {
    writeFileSync(join(root, "wget"), '#!/bin/sh\n[ "$API" = ready ]\n', { mode: 0o755 });
    writeFileSync(join(root, "sleep"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    writeFileSync(join(root, "psql"), '#!/bin/sh\necho "psql $*"\nexit "$SQL"\n', { mode: 0o755 });
    const result = spawnSync("sh", [join(REPO_ROOT, "scripts/seed/compose.sh")], {
      cwd: root,
      encoding: "utf8",
      env: childEnv({ PATH: `${root}:/usr/bin:/bin`, API: api, SQL: String(sql) }),
      timeout: CHILD_TIMEOUT_MS,
    });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(expected);
    expect(result.stdout.includes("サンプルの募集を入れた")).toBe(expected === 0);
    expect(result.stdout.includes("--single-transaction")).toBe(api === "ready");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
