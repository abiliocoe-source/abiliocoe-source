// Opens each Streamlit Community Cloud app in a real browser so it counts as a
// visit. If the app is asleep, clicks "Yes, get this app back up!" and waits
// until the app has loaded again.
import { chromium } from "playwright";

const apps = (process.env.APPS || "")
  .split(/[\s,]+/)
  .filter(Boolean)
  .map((u) => (u.startsWith("http") ? u : `https://${u}`));

if (apps.length === 0) {
  console.error("No apps given. Set APPS to a list of URLs.");
  process.exit(1);
}

const WAKE_BUTTON = '[data-testid="wakeup-button-viewer"], button:has-text("get this app back up")';
const APP_FRAME = 'iframe[title="streamlitApp"]';

async function visit(browser, url) {
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });

    // Wait for either the sleep page or the running app.
    await page.waitForSelector(`${WAKE_BUTTON}, ${APP_FRAME}`, { timeout: 90_000 });
    const first = (await page.locator(WAKE_BUTTON).count()) > 0 ? "asleep" : "awake";

    if (first === "asleep") {
      console.log(`${url}: asleep, clicking the wake-up button`);
      await page.click(WAKE_BUTTON);
      // Booting can take a few minutes on the free plan.
      await page.waitForSelector(APP_FRAME, { timeout: 5 * 60_000 });
    }

    // Make sure the Streamlit app itself rendered inside the frame.
    const frame = page.frameLocator(APP_FRAME);
    await frame.locator('[data-testid="stApp"]').waitFor({ timeout: 3 * 60_000 });
    await page.waitForTimeout(10_000); // stay a moment so the session registers
    console.log(`${url}: OK (${first === "asleep" ? "woken up" : "was already awake"})`);
    return true;
  } catch (err) {
    console.error(`${url}: FAILED - ${err.message.split("\n")[0]}`);
    await page.screenshot({ path: `failed-${new URL(url).hostname}.png`, fullPage: true }).catch(() => {});
    return false;
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch();
let failures = 0;
for (const url of apps) {
  let ok = await visit(browser, url);
  if (!ok) {
    console.log(`${url}: retrying once`);
    ok = await visit(browser, url);
  }
  if (!ok) failures++;
}
await browser.close();

if (failures) {
  console.error(`${failures} of ${apps.length} app(s) could not be reached.`);
  process.exit(1);
}
