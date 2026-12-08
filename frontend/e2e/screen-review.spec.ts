import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";

declare global {
  interface Window {
    axe: typeof axe;
  }
}

const event = {
  id: "demo",
  title: "募集例",
  startsAt: "2027-01-16T05:00:00Z",
  place: "W".repeat(100),
  capacity: 1,
  closed: false,
};

async function checkAccessibility(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }));
  });
  expect(violations).toEqual([]);
}

async function checkWidth(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

for (const width of [320, 390]) {
  test(`${width}px で作成・幹事用・編集の欄と操作が文字200%でも収まる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const longTitle = "W".repeat(100);
    await page.route("**/api/manage/demo", (route) => route.fulfill({ json: { ...event, title: longTitle } }));
    for (const [path, heading] of [
      ["/", "募集を作る"],
      ["/manage/demo", "幹事用の募集管理"],
      ["/manage/demo?edit", "募集を編集"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeFocused();
      await checkAccessibility(page);
      await page.addStyleTag({
        content: "html {font-size:200%} * {letter-spacing:.12em;word-spacing:.16em;line-height:1.5}",
      });
      await checkWidth(page, width);
      await page.keyboard.press("Tab");
      if (path === "/manage/demo") {
        await expect(page.getByRole("link", { name: "募集を編集" })).toBeFocused();
      } else {
        await expect(page.getByLabel("題", { exact: true })).toBeFocused();
      }
      await checkAccessibility(page);
    }
  });
}

test("満員の参加表で共有欄、参加枠、申込操作を順に見つけられ、文字の色対を保つ", async ({ page }) => {
  await page.route("**/api/events/demo", (route) => route.fulfill({ json: event }));
  await page.route("**/api/events/demo/roster", (route) =>
    route.fulfill({
      json: {
        confirmedCount: 1,
        waitlistedCount: 1,
        hasNext: false,
        entries: [
          { seq: 1, rank: 1, name: "参加例" },
          { seq: 2, rank: 2, name: "待ち例" },
        ],
      },
    }),
  );
  await page.goto("/events/demo");
  const share = page.getByRole("textbox", { name: "募集リンク" });
  const capacity = page.getByRole("meter", { name: "参加確定" });
  const apply = page.getByRole("button", { name: "キャンセル待ち" });
  await expect(apply).toBeVisible();
  const [shareBox, capacityBox, applyBox] = await Promise.all([
    share.boundingBox(),
    capacity.boundingBox(),
    apply.boundingBox(),
  ]);
  expect(shareBox!.y + shareBox!.height).toBeLessThanOrEqual(capacityBox!.y);
  expect(capacityBox!.y + capacityBox!.height).toBeLessThanOrEqual(applyBox!.y);
  await checkAccessibility(page);
});

test("本人用リンクの読み込み、503、再試行、辞退確認の各状態を検査する", async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let attempts = 0;
  await page.route("**/api/entries/demo/view", async (route) => {
    if (++attempts === 1) {
      await waiting;
      return route.fulfill({ status: 503 });
    }
    return route.fulfill({
      json: {
        event,
        entry: { eventId: event.id, token: "demo", name: "待ち例", status: "WAITLISTED", waitingNumber: 1 },
      },
    });
  });
  await page.goto("/entries/demo");
  try {
    await expect(page.getByRole("status")).toHaveText("読み込み中");
    await checkAccessibility(page);
  } finally {
    release();
  }
  const retry = page.getByRole("button", { name: "もう一度読み込む" });
  await expect(retry).toBeVisible();
  await checkAccessibility(page);
  await retry.press("Enter");
  await expect(page.getByRole("heading", { name: /キャンセル待ち/ })).toBeFocused();
  await checkAccessibility(page);
  await page.getByRole("button", { name: "辞退する" }).press("Enter");
  await expect(page.getByRole("button", { name: "やめる" })).toBeFocused();
  await checkAccessibility(page);
});

test("募集の送信中は操作名と進捗を示し、続けて送信できない", async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/events", async (route) => {
    await waiting;
    await route.fulfill({ status: 503 });
  });
  await page.goto("/");
  await page.getByLabel("題", { exact: true }).fill(event.title);
  await page.getByLabel("日時（日本時間）").fill("2027-01-16T14:00");
  await page.getByLabel("場所", { exact: true }).fill(event.place);
  await page.getByLabel("定員（人）").fill("1");
  const submit = page.getByRole("button", { name: "作る" });
  await submit.press("Enter");
  try {
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute("aria-busy", "true");
    await expect(page.getByRole("progressbar", { name: "読み込み中" })).toBeVisible();
    await checkAccessibility(page);
  } finally {
    release();
  }
  await expect(submit).toBeEnabled();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("場所", { exact: true })).toHaveValue(event.place);
});
