/**
 * エージェントが画面確認に使う Playwright MCP の設定が、リポジトリだけで headless に立つこと。
 * 手元のユーザー設定に頼ると、別の PC で clone したときに既定の headed で立ち、窓が人の作業の前面に出る。
 */
import { describe, expect, it } from "vitest";
import { read, settings } from "./helpers.ts";

const CONFIG = ".claude/playwright-mcp.json";

/** `.codex/config.toml` の `[mcp_servers.playwright]` の args の2つ目（sh -c の本文）。 */
function codexLaunch(): string | undefined {
  const section = /^\[mcp_servers\.playwright\]\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(read(".codex/config.toml"))?.[1];
  const args = section === undefined ? undefined : /^args = (\[.*\])$/m.exec(section)?.[1];
  return args === undefined ? undefined : (JSON.parse(args) as string[])[1];
}

const claudeLaunch = () =>
  (JSON.parse(read(".mcp.json")) as { mcpServers: Record<string, { command: string; args: string[] }> }).mcpServers[
    "playwright"
  ]?.args[1];

describe("Playwright MCP の設定", () => {
  it("設定ファイルで headless と headless shell を明示している", () => {
    const { browser } = JSON.parse(read(CONFIG)) as {
      browser: { launchOptions: Record<string, unknown>; contextOptions: Record<string, unknown> };
    };
    expect(browser.launchOptions["headless"]).toBe(true);
    expect(browser.launchOptions["channel"]).toBe("chromium-headless-shell");
    expect(browser.contextOptions).toMatchObject({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  });

  it.each([
    ["Claude Code（.mcp.json）", claudeLaunch],
    ["Codex（.codex/config.toml）", codexLaunch],
  ])("%s の起動コマンドが作業ツリーの設定ファイルを読み、版を固定している", (_, launch) => {
    const cmd = launch();
    expect(cmd).toBeDefined();
    expect(cmd).toContain("git rev-parse --show-toplevel");
    expect(cmd).toContain('cd "$HOME"');
    expect(cmd).toMatch(/@playwright\/mcp@\d+\.\d+\.\d+ /);
    expect(cmd).toContain(`--config "$r/${CONFIG}"`);
    expect(cmd).toContain("--image-responses omit");
    expect(cmd).not.toContain("@latest");
  });

  it("Claude Code と Codex で起動コマンドが同じ（版と引数を片方だけ直さない）", () => {
    expect(codexLaunch()).toBe(claudeLaunch());
  });

  it("settings で .mcp.json の playwright を承認し、プラグイン版を切っている（二重に立てない）", () => {
    const s = settings() as unknown as {
      enabledMcpjsonServers?: string[];
      enabledPlugins?: Record<string, boolean>;
    };
    expect(s.enabledMcpjsonServers).toContain("playwright");
    expect(s.enabledPlugins?.["playwright@claude-plugins-official"]).toBe(false);
  });

  it.each([".claude/skills/delegate/SKILL.md", ".codex/config.toml"])(
    "%s に、sandbox の中の Codex にブラウザを起動させない指示がある",
    (file) => {
      expect(read(file)).toContain("HTTP サーバーを起動しない・別のブラウザで試さない");
    },
  );
});
