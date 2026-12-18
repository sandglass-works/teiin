/**
 * エージェントのメモリ（`~/.claude/projects/<名前>/memory/`）へ書く直前に、置き場の確かめを載せる。止めない。
 *
 * 「決まりはリポジトリへ、メモリはこのマシン限定か公開できないことだけ」は、CLAUDE.md と skill `claude-config` の
 * 文面だけでは守られない。メモリ機能には「覚えたことはメモリへ」という組み込みの指示があり、「覚えておいて」と
 * 言われたエージェントは skill を開かずにメモリへ書く。メモリは clone・人・PC の間で共有されず、Codex にも届かないので、
 * そこに入った決まりは他では効かない。書く瞬間を捕まえられるのはフックだけ。
 *
 * 止めないのは、手元のパスや公開できないことはメモリが正しい置き場だから。知らせるだけのフックが
 * `permissionDecision` を返すと権限の穴になる（`"allow"` は通常の許可の流れを飛ばす）ので、文脈だけを返す。
 */
import type { CheckContext } from "../lib/types.ts";
import { stringField } from "../lib/types.ts";

const MEMORY_PATH = /\.claude\/projects\/[^/]+\/memory(\/|$)/;

/** 書き込みの動詞。読むだけ（cat・ls・grep）と消す（rm。移した後の片づけ）では載せない。 */
const WRITERS = new Set(["tee", "mv", "cp", "touch", "install", "ln"]);
const IN_PLACE = new Set(["sed", "perl"]);

export const MEMORY_NOTE = [
  "エージェントのメモリへ書こうとしている。書く前に置き場を確かめる（このフックは止めない）:",
  "- メモリに置くのは、このマシン限定のこと（手元のパス・インストールの癖）と、public なリポジトリに書けないことだけ。",
  "- このリポジトリで作業する誰にでも効くこと（「今後は〜する」という規約・手順・決定・事実）はリポジトリへ書く。置き場は skill `claude-config` で決める。食い違ったらリポジトリが正。",
  "- その対応でしか使わないこと（今回の経緯・日付つきの出来事・作業中の決めごと）と、リポジトリに既にあることも書かない。メモリの索引は毎回読み込まれ、二度と使わない内容は読み込みの量だけ増やす。書くなら、他の対応でも使える言い回しにする。",
  "- 既にメモリへ書いてしまったなら、リポジトリへ移してメモリ側を消す。",
  "- 報告では「メモリに保存した」で済ませず、どこへ書いたか（メモリに残したならその理由）を1行で言う。",
].join("\n");

const isMemoryPath = (p: string) => MEMORY_PATH.test(p);

/** メモリへ書く操作なら載せる文を返す。 */
export function memoryPlacementNote({ tool, toolInput, commands }: CheckContext): string | undefined {
  if (tool === "Write" || tool === "Edit" || tool === "MultiEdit" || tool === "NotebookEdit") {
    const file = stringField(toolInput, "file_path") ?? stringField(toolInput, "notebook_path");
    return file !== undefined && isMemoryPath(file) ? MEMORY_NOTE : undefined;
  }
  if (tool !== "Bash" || commands === undefined) return undefined;
  const writes = commands.some((c) => {
    if (c.redirectTargets.some(isMemoryPath)) return true;
    const [verb, ...args] = c.argv;
    if (verb === undefined || !args.some(isMemoryPath)) return false;
    if (WRITERS.has(verb)) return true;
    return IN_PLACE.has(verb) && args.some((a) => /^-[A-Za-z]*i/.test(a));
  });
  return writes ? MEMORY_NOTE : undefined;
}
