/**
 * 画面が API を呼ぶ型（frontend/src/api/schema.d.ts）を、API の OpenAPI（frontend/src/api/openapi.json）から作る。
 *
 *   pnpm api:types   … API のテストで openapi.json を書き直してから、これで型を書き直す（ふだんはこちら）
 *   node scripts/api-types.ts   … openapi.json から型だけを書き直す
 *
 * ずれの検査は2段:
 *   API ↔ openapi.json     … backend の OpenApiSpecTests（api:check）
 *   openapi.json ↔ 型      … tests/api-types.test.ts（test）。どちらも品質ゲートで落ちる
 *
 * openapi-typescript は、ルートの `typescript` が提供する TypeScript 6 の JS API で型を作る。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString, COMMENT_HEADER, type OpenAPI3 } from "openapi-typescript";

export const SPEC = fileURLToPath(new URL("../frontend/src/api/openapi.json", import.meta.url));
export const SCHEMA = fileURLToPath(new URL("../frontend/src/api/schema.d.ts", import.meta.url));

/** openapi.json から型のファイルの中身を作る。 */
export async function renderSchema(): Promise<string> {
  const spec = JSON.parse(readFileSync(SPEC, "utf8")) as OpenAPI3;
  return COMMENT_HEADER + astToString(await openapiTS(spec, { silent: true }));
}

if (import.meta.main) {
  writeFileSync(SCHEMA, await renderSchema());
  console.log("api:types: frontend/src/api/schema.d.ts を書き直した");
}
