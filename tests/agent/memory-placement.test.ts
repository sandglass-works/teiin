/**
 * メモリへ書く直前に置き場の確かめを載せる（.claude/hooks/notes/memory-placement.ts）。止めない。
 * 入口から流したときに deny を返さないことは hooks.shell.test.ts。
 */
import { describe, expect, it } from "vitest";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { MEMORY_NOTE, memoryPlacementNote } from "../../.claude/hooks/notes/memory-placement.ts";

const MEMORY = "/home/u/.claude/projects/-x-teiin/memory";

function note(tool: string, input: string | Record<string, unknown>): string | undefined {
  const toolInput = typeof input === "string" ? { command: input } : input;
  const commands = tool === "Bash" ? commandsOf(String(toolInput["command"])) : undefined;
  return memoryPlacementNote({ tool, toolInput, cwd: "/tmp", commands });
}

const MUST_NOTE: readonly [string, string | Record<string, unknown>][] = [
  ["Write", { file_path: `${MEMORY}/rule.md` }],
  ["Edit", { file_path: `${MEMORY}/MEMORY.md` }],
  ["MultiEdit", { file_path: `${MEMORY}/MEMORY.md` }],
  ["Write", { file_path: "~/.claude/projects/-x-teiin/memory/rule.md" }],
  ["Bash", `echo x > ${MEMORY}/rule.md`],
  ["Bash", `echo x >> ${MEMORY}/MEMORY.md`],
  ["Bash", `cat <<'EOF' > ${MEMORY}/rule.md\nx\nEOF`],
  ["Bash", `printf x | tee -a ${MEMORY}/MEMORY.md`],
  ["Bash", `sed -i '' 's/a/b/' ${MEMORY}/MEMORY.md`],
  ["Bash", `perl -pi -e 's/a/b/' ${MEMORY}/MEMORY.md`],
  ["Bash", `cp notes.md ${MEMORY}/`],
  ["Bash", `mv /tmp/x.md ${MEMORY}/x.md`],
  ["Bash", `touch ${MEMORY}/x.md`],
];

const MUST_PASS: readonly [string, string | Record<string, unknown>][] = [
  ["Read", { file_path: `${MEMORY}/MEMORY.md` }],
  ["Write", { file_path: "/tmp/x/memory/rule.md" }],
  ["Write", { file_path: "docs/agents.md" }],
  ["Bash", `cat ${MEMORY}/MEMORY.md`],
  ["Bash", `ls ${MEMORY}`],
  ["Bash", `grep -rn x ${MEMORY}`],
  ["Bash", `sed -n 1,5p ${MEMORY}/MEMORY.md`],
  // 移した後の片づけ
  ["Bash", `rm ${MEMORY}/old.md`],
  // パスが本文に出るだけ
  ["Bash", `echo "${MEMORY}/x.md" > /tmp/out.txt`],
  ["Bash", `git commit -m "メモリ（${MEMORY}）から移した"`],
];

describe("メモリへ書く直前に置き場の確かめを載せる", () => {
  it.each(MUST_NOTE)("載せる: %s %j", (tool, input) => {
    expect(note(tool, input)).toBe(MEMORY_NOTE);
  });

  it.each(MUST_PASS)("載せない: %s %j", (tool, input) => {
    expect(note(tool, input)).toBeUndefined();
  });

  it("文に置き場の決め方と、一度きりの内容を置かないことがある", () => {
    expect(MEMORY_NOTE).toContain("claude-config");
    expect(MEMORY_NOTE).toContain("その対応でしか使わないこと");
    expect(MEMORY_NOTE).toContain("リポジトリに既にあること");
  });
});
