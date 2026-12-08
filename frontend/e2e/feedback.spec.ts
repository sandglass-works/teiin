import { expect, test } from "@playwright/test";

test("無効な欄に修正方法を結び付け、修正後は入力を保って募集を作れる", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "募集を作る" })).toBeFocused();
  const title = page.getByLabel("題", { exact: true });
  const place = page.getByLabel("場所", { exact: true });
  const capacity = page.getByLabel("定員（人）", { exact: true });
  const submit = page.getByRole("button", { name: "作る" });
  await submit.click();
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleDescription(/100文字/);
  await title.fill("　 ");
  await page.getByLabel("日時（日本時間）").fill("2027-01-16T14:00");
  await place.fill("　 ");
  await capacity.fill("0");
  await submit.click();
  await expect(title).toBeFocused();
  await title.fill("募集例");
  await submit.click();
  await expect(place).toBeFocused();
  await place.fill("広場");
  for (const invalid of ["0", "1000"]) {
    await capacity.fill(invalid);
    await submit.click();
    await expect(capacity).toBeFocused();
    await expect(capacity).toHaveAccessibleDescription(/1〜999/);
  }
  await capacity.fill("2");
  await page.route("**/api/events", (route) =>
    route.fulfill({ status: 400, json: { type: "about:blank", title: "Bad Request", status: 400, fields: ["place"] } }),
  );
  await submit.click();
  await expect(place).toBeFocused();
  await expect(place).toHaveAccessibleDescription(/100文字/);
  await page.unrouteAll();
  await place.fill("会場");
  await submit.click();
  await expect(page.getByRole("heading", { name: "募集例" })).toBeVisible();
});

test("低速な直訪では読み込みを表示し、503後の再試行と無効なリンクを案内する", async ({ page }) => {
  let attempts = 0;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/entries/demo/view", async (route) => {
    attempts++;
    await waiting;
    if (attempts === 1) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        entry: { token: "demo", eventId: "sample", name: "参加例", status: "CONFIRMED", waitingNumber: 0 },
        event: { id: "sample", title: "募集例", startsAt: "2027-01-16T05:00:00Z", place: "広場", capacity: 1 },
      },
    });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/entries/demo");
  await expect(page.getByRole("status")).toHaveText("読み込み中");
  release();
  await page.getByRole("button", { name: "もう一度読み込む" }).click();
  await expect(page.getByRole("heading", { name: "参加確定" })).toBeFocused();
  for (const status of [404, 410]) {
    await page.route("**/api/entries/absent/view", (route) => route.fulfill({ status }));
    await page.goto("/entries/absent");
    await expect(page.getByText("受け取ったリンクを確認してください。")).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
  }
});
