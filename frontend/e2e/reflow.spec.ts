import { expect, test } from "@playwright/test";

for (const width of [320, 390, 1280]) {
  test(`${width}px で長い募集と表示名を読み、文字を拡大しても申し込める`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    for (const [letter, full] of [
      ["W", true],
      ["集", false],
    ] as const) {
      const event = {
        id: "sample",
        title: letter.repeat(100),
        place: letter.repeat(100),
        startsAt: "2027-01-16T05:00:00Z",
        capacity: 1,
      };
      const name = letter.repeat(30);
      const entry = { eventId: event.id, token: "sample", name, status: "WAITLISTED", waitingNumber: 1 };
      await page.route("**/api/events/sample", (route) => route.fulfill({ json: event }));
      await page.route("**/api/events/sample/roster", (route) =>
        route.fulfill({
          json: {
            confirmedCount: full ? 1 : 0,
            waitlistedCount: 0,
            entries: full ? [{ seq: 1, rank: 1, name }] : [],
            hasNext: false,
          },
        }),
      );
      await page.route("**/api/entries/sample/view", (route) => route.fulfill({ json: { entry, event } }));
      for (const path of ["/events/sample", "/entries/sample"]) {
        await page.goto(path);
        const heading = page.getByRole("heading", { level: 1 });
        await expect(heading).toBeVisible();
        for (const scale of [100, 200]) {
          await page.addStyleTag({
            content: `html { font-size: ${scale}% } * { letter-spacing: .12em; word-spacing: .16em; line-height: 1.5 }`,
          });
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          if (path.startsWith("/events")) {
            const input = page.getByLabel("表示名");
            await input.fill(name);
            expect((await input.boundingBox())!.width).toBeGreaterThanOrEqual(80);
            await input.press("Tab");
            await expect(page.getByRole("button", { name: full ? "キャンセル待ち" : "申し込む" })).toBeFocused();
          } else {
            const card = page.getByRole("link", { name: `参加表: ${event.title}` });
            await card.focus();
            await expect(card).toBeFocused();
            const title = card.getByText(event.title, { exact: true }).first();
            expect((await title.boundingBox())!.width).toBeGreaterThanOrEqual(32);
          }
        }
      }
      await page.unrouteAll();
    }
  });
}
