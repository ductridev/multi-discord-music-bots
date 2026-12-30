import { expect, test, type Page } from "@playwright/test";
import type { WrappedData } from "../src/types/api";
import { LONG_TITLE, type Reply, fail, mockApi, ok } from "./mock-api";

const song = (title: string, plays: number) => ({
  url: `https://example.com/${plays}`,
  title,
  plays,
  seconds: plays * 200,
  image: null,
});
const artist = (name: string, plays: number) => ({ name, plays, seconds: plays * 200, songs: 3, image: null });
const texts = {
  persona: "🔁 Fan trung thành",
  personaText: "Đã thích bài nào là bạn nghe đi nghe lại.",
  thin: "Chưa có nhiều dữ liệu về bạn nên Wrapped này có thể chưa chính xác. Hãy dùng bot nhiều hơn trong năm 2027 để có Wrapped xịn hơn nhé!",
  none: "Bạn chưa nghe bài nào",
};

const data: WrappedData = {
  user: { name: "Thảo ✨", avatar: null },
  recap: {
    year: 2026,
    persona: "repeater",
    thin: true,
    plays: 1234,
    seconds: 300_000,
    songCount: 321,
    artistCount: 88,
    streak: 12,
    place: { rank: 7, total: 349 },
    songs: [song(LONG_TITLE, 90), song("밤편지", 60), song("7 Years", 40), song("Lạc Trôi", 20), song("Hết", 10)],
    topSongFan: { rank: 1, total: 40 },
    repeat: { day: "2026-03-02", url: "https://example.com/90", title: LONG_TITLE, plays: 29 },
    onlyMine: { count: 49 },
    artists: [artist("Sơn Tùng M-TP Official", 100), artist("IU", 60), artist("Lukas Graham", 40)],
    biggestDay: { day: "2026-03-02", plays: 46 },
    longestSession: { at: Date.parse("2026-03-02T12:00:00Z"), seconds: 16_680 },
    // The highest bar is the last one, next to the mascot.
    months: Array.from({ length: 12 }, (_, i) => ({ plays: (i + 1) * 100, seconds: 1000, top: song("Lạc Trôi", 9) })),
    hours: Array.from({ length: 24 }, (_, hour) => hour * 500),
    weekdays: [40_000, 40_000, 40_000, 40_000, 40_000, 50_000, 50_000],
    crowd: { people: 14, url: "https://example.com/90", title: LONG_TITLE },
    commands: { total: 500 },
    playlists: { count: 2, songs: 40 },
  },
  texts: { vi: texts, en: { ...texts, persona: "🔁 Loyal fan" } },
};

const routes = (reply: () => Reply = () => ok(data)) => ({ "GET /api/wrapped": reply });

/** Nothing here may reach YouTube. */
async function openWrapped(page: Page, handlers: Parameters<typeof mockApi>[1] = routes(), url = "/wrapped?lang=vi") {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: "text/html", body: "" }));
  const requests = await mockApi(page, handlers);
  await page.goto(url);
  return requests;
}

const slide = (page: Page, number: number) => page.getByRole("region", { name: `Trang ${number}`, exact: true });

test("a visitor signs in with Discord, sees only this page, and comes back to it", async ({ page }) => {
  let signedIn = false;
  const requests = await openWrapped(
    page,
    {
      ...routes(() => (signedIn ? ok(data) : fail(401, "Not signed in"))),
      "POST /api/wrapped/login": () => {
        signedIn = true;
        return ok(null);
      },
    },
    "/wrapped?lang=vi&year=2026"
  );
  await page.route("https://discord.com/**", (route) => route.fulfill({ body: "Discord" }));
  await page.getByRole("button", { name: "Đăng nhập bằng Discord" }).click();
  await page.waitForURL("https://discord.com/**");

  const asked = new URL(page.url()).searchParams;
  expect(asked.get("scope")).toBe("identify");
  await page.goto(`/auth/callback?code=abc&state=${asked.get("state")}`);

  await expect(page).toHaveURL(/\/wrapped\?lang=vi&year=2026$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Một năm 2026 đầy âm nhạc của bạn đã sẵn sàng");
  const paths = requests.map((request) => new URL(request.url()).pathname);
  expect(paths.filter((path) => !path.startsWith("/api/wrapped"))).toEqual([]);
});

test("a refused sign-in leads back with a message", async ({ page }) => {
  await openWrapped(page, routes(() => fail(401, "Not signed in")));
  await page.evaluate(() => {
    sessionStorage.setItem("oauth_state", "right");
    sessionStorage.setItem("oauth_return", "/wrapped?lang=vi");
  });
  await page.goto("/auth/callback?code=abc&state=wrong");
  await expect(page).toHaveURL(/\/wrapped\?lang=vi&error=login$/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Đăng nhập chưa thành công. Bạn thử lại nhé.");
});

test("says when no Wrapped is available, and does not ask for a sign-in then", async ({ page }) => {
  await openWrapped(page, routes(() => fail(404, "No Wrapped is available right now")));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hiện chưa có Wrapped");
  await expect(page.getByRole("button", { name: /Discord/ })).toHaveCount(0);
});

test("somebody without plays gets one friendly slide", async ({ page }) => {
  const empty = { ...data, recap: { ...data.recap, plays: 0, seconds: 0, songs: [], artists: [], thin: true } };
  await openWrapped(page, routes(() => ok(empty)));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(texts.none);
  await expect(page.getByText(texts.thin)).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu" })).toHaveCount(0);
});

test("the story runs by itself, pauses, and follows every control", async ({ page }) => {
  await openWrapped(page);
  await expect(page.locator("iframe")).toHaveCount(0);

  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(slide(page, 2)).not.toHaveAttribute("inert");
  // Music only after the press
  await expect(page.locator("iframe")).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/.*list=/);
  await expect(slide(page, 2)).toContainText("5.000");

  const arrived = Date.now();
  await expect(slide(page, 3)).not.toHaveAttribute("inert", { timeout: 10_000 });
  expect(Date.now() - arrived).toBeGreaterThan(4_000);

  await page.getByRole("button", { name: "Tự chuyển trang" }).click();
  await page.waitForTimeout(8_000);
  await expect(slide(page, 3)).not.toHaveAttribute("inert");

  // Two quick presses are two slides, although the first scroll still runs.
  await page.getByRole("button", { name: "Trang sau" }).dblclick();
  await expect(slide(page, 5)).not.toHaveAttribute("inert");
  await page.keyboard.press("ArrowRight");
  await expect(slide(page, 6)).not.toHaveAttribute("inert");
  await page.waitForTimeout(1_000);
  await page.mouse.move(500, 300);
  await page.mouse.wheel(0, 120);
  await expect(slide(page, 7)).not.toHaveAttribute("inert");
  await page.getByRole("button", { name: "Trang 10", exact: true }).click();
  await expect(slide(page, 10)).not.toHaveAttribute("inert");
  await expect(page.getByRole("button", { name: "Trang sau" })).toBeDisabled();
  await expect(slide(page, 10).getByRole("link", { name: "Lưu ảnh" })).toHaveAttribute(
    "href",
    "/api/wrapped/card?year=2026&lang=vi"
  );

  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "Watch again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your 2026 in music is ready");
});

test("another person can sign in instead", async ({ page }) => {
  let signedIn = true;
  await openWrapped(page, {
    ...routes(() => (signedIn ? ok(data) : fail(401, "Not signed in"))),
    "POST /api/wrapped/logout": () => {
      signedIn = false;
      return ok(null);
    },
  });
  await page.getByRole("button", { name: "Không phải bạn? Đổi tài khoản" }).click();
  await expect(page.getByRole("button", { name: "Đăng nhập bằng Discord" })).toBeVisible();
});

for (const [name, width, height] of [
  ["a phone", 390, 844],
  ["a small phone", 360, 640],
  ["a phone on its side", 844, 390],
  ["a laptop", 1366, 700],
] as const) {
  test(`every slide fits on ${name}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openWrapped(page);
    await expect(page.getByRole("button", { name: "Bắt đầu" })).toBeVisible();

    for (let number = 1; number <= 10; number++) {
      await page.getByRole("button", { name: `Trang ${number}`, exact: true }).click();
      await expect(slide(page, number)).not.toHaveAttribute("inert");
      await page.screenshot({ path: info.outputPath(`${number}.png`) });
      // No word may be cut off, or lie under the bar at the top or the buttons at the bottom.
      const outside = await slide(page, number).evaluate((element) =>
{
        const header = document.querySelector("header")!.getBoundingClientRect();
        const nav = document.querySelector("nav")!.getBoundingClientRect();
        const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const hidden: string[] = [];
        while (words.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(words.currentNode);
          const box = range.getBoundingClientRect();
          const decoration = words.currentNode.parentElement!.closest("[class*=year]");
          if (decoration || !words.currentNode.textContent!.trim() || getComputedStyle(words.currentNode.parentElement!).visibility === "hidden") continue;
          // A title that ends in dots is as wide as its box.
          const right = Math.min(box.right, words.currentNode.parentElement!.getBoundingClientRect().right);
          const cut = box.top < header.bottom - 4 || box.left < 0 || right > innerWidth || box.bottom > innerHeight;
          const covered = right > nav.left && box.bottom > nav.top + 4;
          if (cut || covered) hidden.push(words.currentNode.textContent!);
        }
        return hidden;
      });
      expect.soft(outside, `slide ${number}`).toEqual([]);
    }
  });
}
