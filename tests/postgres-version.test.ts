/**
 * 手元（compose.yaml の db）と API のテスト（Testcontainers）で、PostgreSQL の版をそろえる（docs/architecture.md）。
 *
 * Dependabot は compose.yaml の側しか上げない（Java の文字列は読まない）。片方だけ上がった PR をここで落とし、
 * もう片方も同じ PR で上げさせる。
 *
 * 手元の DB の volume 名にもメジャー版を入れる。postgres のイメージは、古い版のデータが残る volume では起動しないので、
 * 版を上げたら新しい volume で作り直す（手元の DB は使い捨て）。古い版のブランチへ戻っても、そちらの volume が残っている。
 */
import { describe, expect, it } from "vitest";
import { readSource } from "./lib/sources.ts";

const COMPOSE = "compose.yaml";
const TESTCONTAINERS = "backend/src/test/java/teiin/TestcontainersConfiguration.java";

function composeImage(text: string, service: string): string | undefined {
  return new RegExp(`^ {2}${service}:\\n(?: {4}.*\\n)*? {4}image: (\\S+)$`, "m").exec(text)?.[1];
}

function composeDbImage(text: string): string | undefined {
  return composeImage(text, "db");
}

/** db がマウントしている volume の名前。 */
function composeDbVolume(text: string): string | undefined {
  return /^ {2}db:\n(?: {4}.*\n| {6}.*\n)*? {6}- ([\w-]+):\/var\/lib\/postgresql$/m.exec(text)?.[1];
}

function majorOf(image: string | undefined): string | undefined {
  return /^postgres:(\d+)/.exec(image ?? "")?.[1];
}

function testcontainersImage(text: string): string | undefined {
  return /POSTGRES_IMAGE = "([^"]+)"/.exec(text)?.[1];
}

describe("PostgreSQL の版", () => {
  it("読み取りが空振りしていない", () => {
    expect(composeDbImage("services:\n  db:\n    image: postgres:1-alpine\n    container_name: x\n")).toBe(
      "postgres:1-alpine",
    );
    expect(composeDbImage("services:\n  api:\n    image: x\n")).toBeUndefined();
    expect(testcontainersImage('static final String POSTGRES_IMAGE = "postgres:1-alpine";')).toBe("postgres:1-alpine");
    expect(
      composeDbVolume(
        "services:\n  db:\n    image: x\n    volumes:\n      # c\n      - db-data-1:/var/lib/postgresql\n",
      ),
    ).toBe("db-data-1");
    expect(majorOf("postgres:19-alpine")).toBe("19");
  });

  it("compose.yaml の db と Testcontainers が同じイメージを使う", () => {
    const compose = composeDbImage(readSource(COMPOSE));
    const tests = testcontainersImage(readSource(TESTCONTAINERS));
    expect(compose, `${COMPOSE} の db の image を読めない`).toMatch(/^postgres:/);
    expect(
      tests,
      `${TESTCONTAINERS} の POSTGRES_IMAGE を ${COMPOSE} の db（${compose}）と同じにする。Dependabot は compose の側しか上げない`,
    ).toBe(compose);
  });

  it.each(["db-prepare", "seed"])("%s の psql も db と同じイメージを使う", (service) => {
    const text = readSource(COMPOSE);
    expect(composeImage("services:\n  seed:\n    # c\n    image: postgres:1-alpine\n", "seed")).toBe(
      "postgres:1-alpine",
    );
    expect(composeImage(text, service), `${COMPOSE} の ${service} の image を db と同じにする`).toBe(
      composeDbImage(text),
    );
  });

  it("db の volume 名がメジャー版を持つ（版を上げたら新しい volume で作り直す）", () => {
    const text = readSource(COMPOSE);
    const major = majorOf(composeDbImage(text));
    const volume = composeDbVolume(text);
    expect(major, `${COMPOSE} の db の image から版を読めない`).toBeDefined();
    expect(
      volume,
      `${COMPOSE} の db の volume 名を ...-${major} にする（古い版のデータが残る volume では起動しない）`,
    ).toBe(`db-data-${major}`);
    expect(text, `${COMPOSE} の volumes: に ${volume} を宣言する`).toMatch(
      new RegExp(`^volumes:\\n(?: {2}.*\\n)*? {2}${volume}:$`, "m"),
    );
  });
});
