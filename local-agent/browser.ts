import fs from 'node:fs';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import type { BrowserConsoleError, BrowserDomInspection, BrowserTabInfo } from '../src/types/novair.js';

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
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private errors: BrowserConsoleError[] = [];
  private viewportSize = { width: 1280, height: 800 };

  isActive(): boolean {
    return Boolean(this.browser?.isConnected());
  }

  private attachPageListeners(targetPage: Page) {
    targetPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        this.pushError({
          kind: 'console',
          message: msg.text(),
          url: targetPage.url(),
          timestamp: new Date().toISOString(),
        });
      }
    });
    targetPage.on('pageerror', (err) => {
      this.pushError({
        kind: 'pageerror',
        message: err.message,
        url: targetPage.url(),
        timestamp: new Date().toISOString(),
      });
    });
    targetPage.on('requestfailed', (req) => {
      this.pushError({
        kind: 'requestfailed',
        message: req.failure()?.errorText || 'Network request failed',
        url: req.url(),
        timestamp: new Date().toISOString(),
      });
    });
  }

  private pushError(entry: BrowserConsoleError) {
    this.errors.push(entry);
    if (this.errors.length > 50) {
      this.errors = this.errors.slice(-50);
    }
  }

  private async ensurePage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) {
      return this.page;
    }

    if (!this.browser || !this.browser.isConnected()) {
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

      this.context = await this.browser.newContext({
        viewport: this.viewportSize,
      });
    }

    if (!this.context) {
      this.context = await this.browser.newContext({ viewport: this.viewportSize });
    }

    const pages = this.context.pages();
    this.page = pages.length > 0 ? pages[0] : await this.context.newPage();
    this.attachPageListeners(this.page);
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

  async scrollPage(direction: 'up' | 'down' | 'top' | 'bottom', amount = 600): Promise<{ scrollY: number; maxScrollY: number }> {
    const page = await this.ensurePage();
    return page.evaluate(
      ({ dir, px }) => {
        const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (dir === 'top') window.scrollTo(0, 0);
        else if (dir === 'bottom') window.scrollTo(0, max);
        else if (dir === 'up') window.scrollBy(0, -px);
        else window.scrollBy(0, px);
        return { scrollY: Math.round(window.scrollY), maxScrollY: Math.round(max) };
      },
      { dir: direction, px: amount },
    );
  }

  async waitForElement(selector: string, timeoutMs = 8000): Promise<{ found: boolean; selector: string }> {
    const page = await this.ensurePage();
    await page.locator(selector).first().waitFor({ state: 'visible', timeout: Math.min(Math.max(timeoutMs, 500), 20_000) });
    return { found: true, selector };
  }

  async inspectDom(): Promise<BrowserDomInspection> {
    const page = await this.ensurePage();
    const dom = await page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .slice(0, 15)
        .map((h) => ({ tag: h.tagName.toLowerCase(), text: (h.textContent || '').trim().slice(0, 120) }));
      const linksCount = document.querySelectorAll('a[href]').length;
      const buttons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"]'))
        .slice(0, 20)
        .map((btn, i) => {
          const el = btn as HTMLElement;
          const idSel = el.id ? `#${el.id}` : `button:nth-of-type(${i + 1})`;
          return {
            text: (el.innerText || (el as HTMLInputElement).value || el.getAttribute('aria-label') || '').trim().slice(0, 80),
            selector: idSel,
          };
        });
      const inputs = Array.from(document.querySelectorAll('input, textarea, select'))
        .slice(0, 20)
        .map((el) => {
          const inp = el as HTMLInputElement;
          const selector = inp.id ? `#${inp.id}` : inp.name ? `[name="${inp.name}"]` : inp.tagName.toLowerCase();
          return {
            name: inp.name || inp.id || '',
            type: inp.type || 'text',
            placeholder: inp.placeholder || '',
            selector,
          };
        });
      return { headings, linksCount, buttons, inputs };
    });

    return {
      url: page.url(),
      title: await page.title(),
      viewport: this.viewportSize,
      ...dom,
      errors: [...this.errors],
    };
  }

  async listTabs(): Promise<BrowserTabInfo[]> {
    if (!this.context) return [];
    const pages = this.context.pages();
    const results: BrowserTabInfo[] = [];
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      results.push({
        index: i,
        url: p.url(),
        title: await p.title().catch(() => p.url()),
        active: p === this.page,
      });
    }
    return results;
  }

  async newTab(url?: string): Promise<BrowserTabInfo[]> {
    await this.ensurePage();
    if (!this.context) throw new Error('Browser context unavailable.');
    const tab = await this.context.newPage();
    this.attachPageListeners(tab);
    this.page = tab;
    if (url?.trim()) {
      const safeUrl = validateBrowserUrl(url);
      await tab.goto(safeUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });
    }
    return this.listTabs();
  }

  async switchTab(index: number): Promise<BrowserTabInfo[]> {
    if (!this.context) throw new Error('No open browser tabs.');
    const pages = this.context.pages();
    if (index < 0 || index >= pages.length) {
      throw new Error(`Invalid tab index: ${index}`);
    }
    this.page = pages[index];
    await this.page.bringToFront();
    return this.listTabs();
  }

  async closeTab(index: number): Promise<BrowserTabInfo[]> {
    if (!this.context) return [];
    const pages = this.context.pages();
    if (index < 0 || index >= pages.length) {
      throw new Error(`Invalid tab index: ${index}`);
    }
    const target = pages[index];
    await target.close().catch(() => {});
    const remaining = this.context.pages();
    this.page = remaining.length > 0 ? remaining[Math.max(0, index - 1)] : null;
    return this.listTabs();
  }

  async goBack(): Promise<{ url: string; title: string }> {
    const page = await this.ensurePage();
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => {});
    return { url: page.url(), title: await page.title() };
  }

  async goForward(): Promise<{ url: string; title: string }> {
    const page = await this.ensurePage();
    await page.goForward({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => {});
    return { url: page.url(), title: await page.title() };
  }

  async setViewport(preset: 'desktop' | 'tablet' | 'mobile'): Promise<{ width: number; height: number }> {
    const size =
      preset === 'mobile'
        ? { width: 390, height: 844 }
        : preset === 'tablet'
          ? { width: 768, height: 1024 }
          : { width: 1280, height: 800 };
    this.viewportSize = size;
    const page = await this.ensurePage();
    await page.setViewportSize(size);
    return size;
  }

  getErrors(clear = false): BrowserConsoleError[] {
    const copy = [...this.errors];
    if (clear) this.errors = [];
    return copy;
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
      this.context = null;
      this.page = null;
      this.errors = [];
    }
  }
}
