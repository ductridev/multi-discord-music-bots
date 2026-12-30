import { expect, test, type Page } from "@playwright/test";
import { LONG_TITLE, NHAC_SERVER, bots, fail, mockApi, ok, players } from "./mock-api";

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const serverOptions = (page: Page) =>
  page.getByRole("listbox", { name: "Servers" }).getByRole("option");

const searchParam = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

test("a visitor without a session lands on the login page", async ({ page }) => {
  await mockApi(page, { "GET /api/auth/me": () => fail(401, "Not signed in") });
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: /discord/i })).toBeVisible();
});

test.describe("home", () => {
  test("shows the fleet and what is playing", async ({ page }) => {
    await mockApi(page);
    await page.goto("/dashboard");

    await expect(page.getByText("2 of 3")).toBeVisible();
    await expect(page.getByText("1 not online")).toBeVisible();

    const firstBot = section(page, "Bots").getByRole("listitem").first();
    await expect(firstBot).toContainText("[101b] BuNgo Bot Music");
    await expect(firstBot).toContainText("Offline");

    const playing = section(page, "Playing now").getByRole("listitem");
    await expect(playing).toHaveCount(2);
    await expect(playing.first()).toContainText(LONG_TITLE);
    await expect(playing.first()).toContainText("Hội Mê Nhạc 🎵");

    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("a failed overview can be retried and does not hide the bots", async ({ page }) => {
    let broken = true;
    await mockApi(page, {
      "GET /api/stats/overview": () =>
        broken
          ? fail(500, "Database is not available")
          : ok({
              onlineBots: 3,
              totalBots: 3,
              totalServers: 1,
              totalMembers: 1,
              playingPlayers: 0,
              idlePlayers: 0,
              totalPlays: 0,
            }),
    });
    await page.goto("/dashboard");

    const alert = page.getByRole("alert").filter({ hasText: "Database is not available" });
    await expect(alert).toBeVisible();
    await expect(section(page, "Bots").getByRole("listitem")).toHaveCount(bots.length);

    broken = false;
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("All online")).toBeVisible();
  });
});

test.describe("bots", () => {
  test("lists every bot", async ({ page }) => {
    await mockApi(page);
    await page.goto("/dashboard/bots");
    for (const { name } of bots) {
      await expect(page.getByRole("main").getByText(name, { exact: true }).first()).toBeVisible();
    }
  });

  test("an API failure is shown as a failure, not as an empty fleet", async ({ page }) => {
    await mockApi(page, { "GET /api/bots": () => fail(500, "Database is not available") });
    await page.goto("/dashboard/bots");
    const main = page.getByRole("main");
    await expect(main.getByRole("alert")).toContainText("Database is not available");
    await expect(main.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(main.getByText(/no bots/i)).toHaveCount(0);
  });

  test("the page of one bot keeps Bots active in the navigation", async ({ page }) => {
    await mockApi(page);
    await page.goto(`/dashboard/bots/${bots[0].id}`);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Bots" })).toHaveAttribute("aria-current", "page");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
  });
});

test("a player control names the bot that it is meant for", async ({ page }) => {
  const control = `POST /api/players/${NHAC_SERVER}/control`;
  const requests = await mockApi(page, { [control]: () => ok({ ...players[1], isPaused: true }) });
  await page.goto("/dashboard/players");

  // Both bots play in the same server, this is the second one.
  const card = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: players[1].currentTrack!.title });
  await card.getByRole("button", { name: /pause/i }).click();

  await expect.poll(() => requests.filter((request) => request.method() === "POST").length).toBe(1);
  const sent = requests.find((request) => request.method() === "POST")!;
  expect(new URL(sent.url()).pathname).toBe(`/api/players/${NHAC_SERVER}/control`);
  expect(sent.postDataJSON()).toEqual({ clientId: bots[1].clientId, action: "pause" });
  expect(sent.headers()["x-csrf-token"]).toBe("test-csrf-token");
});

test.describe("statistics", () => {
  test("filters live in the URL and reach the API", async ({ page }) => {
    const requests = await mockApi(page);
    await page.goto("/dashboard/stats");

    const period = page.getByLabel("Period");
    const server = page.getByRole("combobox", { name: "Server" });
    await expect(period).toHaveValue("last_24_hours");
    await expect(server).toHaveValue("All servers");

    await period.selectOption("last_7_days");
    await expect.poll(() => searchParam(page, "period")).toBe("last_7_days");

    // Typed without marks, chosen with the keyboard only.
    await server.focus();
    await page.keyboard.type("me nhac");
    await expect(serverOptions(page)).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect.poll(() => searchParam(page, "server")).toBe(NHAC_SERVER);
    await expect(server).toHaveValue("Hội Mê Nhạc 🎵");

    await expect
      .poll(() => requests.map((request) => new URL(request.url())).some(
        ({ pathname, searchParams }) =>
          pathname === "/api/stats/lists/tracks" &&
          searchParams.get("period") === "last_7_days" &&
          searchParams.get("guildId") === NHAC_SERVER &&
          // Browsers disagree on the name of this zone.
          ["Asia/Ho_Chi_Minh", "Asia/Saigon"].includes(searchParams.get("tz") ?? "")
      ))
      .toBe(true);

    await page.reload();
    await expect(period).toHaveValue("last_7_days");
    await expect(server).toHaveValue("Hội Mê Nhạc 🎵");

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Bots" }).click();
    await expect(page).toHaveURL(/\/dashboard\/bots$/);
    await page.goBack();
    await expect(period).toHaveValue("last_7_days");
    await expect(server).toHaveValue("Hội Mê Nhạc 🎵");
  });

  test("unknown filters in the URL fall back to the defaults", async ({ page }) => {
    await mockApi(page);
    await page.goto("/dashboard/stats?period=toString&server=abc");
    await expect(page.getByLabel("Period")).toHaveValue("last_24_hours");
    await expect(page.getByRole("combobox", { name: "Server" })).toHaveValue("All servers");
  });

  test("Escape closes the server list and changes nothing", async ({ page }) => {
    await mockApi(page);
    await page.goto("/dashboard/stats");
    const server = page.getByRole("combobox", { name: "Server" });
    await server.click();
    await expect(serverOptions(page)).toHaveCount(3);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(serverOptions(page)).toHaveCount(0);
    await expect(server).toHaveValue("All servers");
    expect(searchParam(page, "server")).toBeNull();
  });

  test("charts say in words and in a table what they show", async ({ page }) => {
    await mockApi(page);
    await page.goto("/dashboard/stats");

    const playsSection = section(page, "Plays over time");
    await expect(playsSection.getByText(/342 plays in total.*Highest: 87 plays, 29 Dec, 21:00/)).toBeVisible();
    await playsSection.getByText("Show as table").click();
    await expect(playsSection.getByRole("row", { name: /29 Dec, 21:00 87 plays/ })).toBeVisible();

    await expect(section(page, "Sources")).toContainText("75%, 300 plays");
    await expect(section(page, "Most active servers")).toContainText("150 heard · 24h");
    await expect(section(page, "Listening time by weekday")).toContainText("Most: Sunday, 14h");
  });

  test("one failed section leaves the others alone", async ({ page }) => {
    await mockApi(page, { "GET /api/stats/lists/tracks": () => fail(500, "Query took too long") });
    await page.goto("/dashboard/stats");
    await expect(section(page, "Most played songs").getByRole("alert")).toContainText("Query took too long");
    await expect(section(page, "Songs requested by")).toContainText("Thảo");
    await expect(section(page, "Most used commands")).toContainText("skip");
  });

  test("an empty period says so instead of drawing an empty chart", async ({ page }) => {
    await mockApi(page, { "GET /api/stats/charts/sources": () => ok([]) });
    await page.goto("/dashboard/stats");
    await expect(section(page, "Sources")).toContainText("Nothing in this period");
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the menu is closed until it is opened, and closes again", async ({ page }) => {
    await mockApi(page);
    await page.goto("/dashboard");
    const openMenu = page.getByRole("button", { name: "Open menu" });
    const menu = page.getByRole("dialog", { name: "Menu" });

    await expect(openMenu).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);

    await openMenu.click();
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("button", { name: "Close menu" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(openMenu).toBeFocused();

    await openMenu.click();
    await menu.getByRole("link", { name: "Players" }).click();
    await expect(page).toHaveURL(/\/dashboard\/players$/);
    await expect(menu).toBeHidden();
  });

  for (const path of ["/dashboard", "/dashboard/bots", "/dashboard/players", "/dashboard/stats"]) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await mockApi(page);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(390);
    });
  }
});
