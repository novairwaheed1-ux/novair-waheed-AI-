import fs from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function validateBrowserUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Browser automation only allows http:// and https:// URLs.');
  }
  const host = parsed.hostname.toLowerCase();
  // Block cloud metadata endpoints explicitly
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new Error('Cloud metadata addresses are blocked.');
  }
  return parsed;
}

function findExecutablePath(): string | undefined {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH && fs.existsSync(process.env.PLAYWRIGHT_EXECUTABLE_PATH)) {
    return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  }
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export class LocalBrowserController {
  private browser: Browser | null = null;
  private page: Page | null = null;

  isActive(): boolean {
    return Boolean(this.browser?.isConnected());
  }

  private async ensurePage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) {
      return this.page;
    }

    const executablePath = findExecutablePath();
    try {
      this.browser = await chromium.launch({
        headless: process.env.NOVAIR_BROWSER_HEADLESS === 'true',
        ...(executablePath ? { executablePath } : {}),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Playwright browser launch failed (${msg}). Install Google Chrome on macOS or run \`npx playwright install chromium\`.`,
      );
    }

    const context = await this.browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    this.page = await context.newPage();
    return this.page;
  }

  private async assertNoSecurityBarrier(page: Page): Promise<void> {
    const barrierDetected = await page.evaluate(() => {
      const bodyText = (document.body?.innerText || '').toLowerCase();
      const hasCaptcha =
        Boolean(document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], #cf-challenge-running')) ||
        bodyText.includes('verify you are human') ||
        bodyText.includes('complete the captcha');
      const hasLoginForm = Boolean(document.querySelector('input[type="password"]'));
      return { hasCaptcha, hasLoginForm };
    });

    if (barrierDetected.hasCaptcha) {
      throw new Error('CAPTCHA / bot-protection challenge detected. NOVAIR does not bypass security protections; please complete it manually.');
    }
    if (barrierDetected.hasLoginForm) {
      throw new Error('Authentication / password wall detected. Please sign in manually in your browser.');
    }
  }

  async openPage(url: string): Promise<{ url: string; title: string; snippet: string }> {
    const safeUrl = validateBrowserUrl(url);
    const page = await this.ensurePage();
    await page.goto(safeUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });
    const title = await page.title();
    const snippet = await page.evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1200));
    return { url: page.url(), title, snippet };
  }

  async readPageContent(): Promise<{
    url: string;
    title: string;
    text: string;
    links: Array<{ text: string; href: string }>;
    inputs: Array<{ tag: string; name: string; placeholder: string; type: string }>;
  }> {
    const page = await this.ensurePage();
    const data = await page.evaluate(() => {
      const text = (document.body?.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 14000);
      const links = Array.from(document.querySelectorAll('a[href]'))
        .slice(0, 25)
        .map((a) => ({
          text: (a.textContent || '').trim().slice(0, 80),
          href: (a as HTMLAnchorElement).href,
        }))
        .filter((l) => l.text && (l.href.startsWith('http://') || l.href.startsWith('https://')));
      const inputs = Array.from(document.querySelectorAll('input, textarea, select'))
        .slice(0, 20)
        .map((el) => {
          const inp = el as HTMLInputElement;
          return {
            tag: el.tagName.toLowerCase(),
            name: inp.name || inp.id || '',
            placeholder: inp.placeholder || '',
            type: inp.type || 'text',
          };
        });
      return { text, links, inputs };
    });

    return {
      url: page.url(),
      title: await page.title(),
      ...data,
    };
  }

  async clickElement(selector: string): Promise<{ clicked: string; currentUrl: string; title: string }> {
    const page = await this.ensurePage();
    await this.assertNoSecurityBarrier(page);
    await page.locator(selector).first().click({ timeout: 8000 });
    await page.waitForLoadState('domcontentloaded').catch(() => {});
    return {
      clicked: selector,
      currentUrl: page.url(),
      title: await page.title(),
    };
  }

  async typeText(selector: string, text: string, pressEnter = false): Promise<{ selector: string; url: string }> {
    const page = await this.ensurePage();
    await this.assertNoSecurityBarrier(page);
    const locator = page.locator(selector).first();
    await locator.fill(text, { timeout: 8000 });
    if (pressEnter) {
      await locator.press('Enter');
      await page.waitForLoadState('domcontentloaded').catch(() => {});
    }
    return { selector, url: page.url() };
  }

  async fillForm(
    fields: Array<{ selector: string; value: string }>,
    submitSelector?: string,
  ): Promise<{ filledCount: number; submitted: boolean; currentUrl: string }> {
    const page = await this.ensurePage();
    await this.assertNoSecurityBarrier(page);
    for (const f of fields) {
      await page.locator(f.selector).first().fill(f.value, { timeout: 8000 });
    }
    if (submitSelector) {
      await page.locator(submitSelector).first().click({ timeout: 8000 });
      await page.waitForLoadState('domcontentloaded').catch(() => {});
    }
    return {
      filledCount: fields.length,
      submitted: Boolean(submitSelector),
      currentUrl: page.url(),
    };
  }

  async takeScreenshot(): Promise<{ url: string; title: string; mimeType: 'image/png'; base64: string }> {
    const page = await this.ensurePage();
    const buf = await page.screenshot({ type: 'png', fullPage: false });
    return {
      url: page.url(),
      title: await page.title(),
      mimeType: 'image/png',
      base64: buf.toString('base64'),
    };
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
      this.page = null;
    }
  }
}
