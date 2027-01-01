import * as cheerio from 'cheerio';
import type {
  AuditContext, AuditResult, AuditorOptions, CategoryResult,
  LinkInfo, ImageInfo, InvalidLinkInfo, SpecialLinkInfo,
  FigureInfo, InlineSvgInfo, PictureElementInfo, RedirectChainEntry,
} from './types.js';
import { CATEGORIES, CATEGORY_MAP } from './rules/categories.js';
import { getRulesByCategory } from './rules/registry.js';
import { buildCategoryResult, buildAuditResult } from './scoring.js';
import './rules/loader.js';
import { isAllowedByRobots } from './robots.js';
import { sameSite } from './page.js';

const DEFAULT_TIMEOUT = 15_000;
const MAX_REDIRECTS = 10;
const AI_CRAWLERS = ['gptbot', 'oai-searchbot', 'claudebot', 'claude-searchbot', 'claude-user', 'anthropic-ai', 'perplexitybot'];

type SiteFiles = Pick<AuditContext, 'robotsTxtContent' | 'aiCrawlerRules' | 'sitemapContent' | 'sitemapUrls' | 'llmsTxtContent'>;
const USER_AGENT = 'Mozilla/5.0 (compatible; seobeast-audit/0.3; +https://seobeast.co/audit)';

export class Auditor {
  private readonly options: Required<Pick<AuditorOptions, 'timeout' | 'measureCwv'>> & AuditorOptions;

  constructor(options: AuditorOptions = {}) {
    this.options = {
      timeout: DEFAULT_TIMEOUT,
      measureCwv: false,
      ...options,
    };
  }

  async audit(url: string): Promise<AuditResult> {
    const startTime = Date.now();
    const { finalUrl, html, headers, statusCode, redirectChain } = await this.fetchPage(url);
    const $ = cheerio.load(html);
    const context = this.buildContext(finalUrl, html, $, headers, statusCode, redirectChain);
    Object.assign(context, await this.fetchSiteFiles(finalUrl));
    const categoryIds = this.getSelectedCategories();
    const categoryResults = await this.runAllCategories(context, categoryIds);
    return buildAuditResult(url, categoryResults, CATEGORIES, new Date().toISOString(), 1, Date.now() - startTime);
  }

  async auditWithCrawl(
    url: string,
    limits: number | { maxPages?: number; concurrency?: number } = {},
    concurrencyArg = 3,
  ): Promise<AuditResult> {
    const { maxPages = 10, concurrency = concurrencyArg } = typeof limits === 'number' ? { maxPages: limits } : limits;
    const startTime = Date.now();
    const pageResults: AuditResult[] = [];
    // Start from where the address really leads, so links to the same site count as internal.
    const start = await this.fetchPage(url).then((p) => p.finalUrl, () => url);
    const origin = new URL(start).origin;
    const visited = new Set<string>();
    const queue = [start];
    const siteFiles = await this.fetchSiteFiles(start);

    while (queue.length > 0 && visited.size < maxPages) {
      const batch = [...new Set(queue.splice(0, Math.min(concurrency, maxPages - visited.size)))].filter((u) => !visited.has(u));
      if (batch.length === 0) continue;
      batch.forEach((u) => visited.add(u));
      const results = await Promise.allSettled(batch.map(async (pageUrl) => {
        const { finalUrl, html, headers, statusCode, redirectChain } = await this.fetchPage(pageUrl);
        const $ = cheerio.load(html);
        const context = this.buildContext(finalUrl, html, $, headers, statusCode, redirectChain);
        Object.assign(context, siteFiles);
        this.discoverLinks(context, queue, origin, visited);
        const categoryIds = this.getSelectedCategories();
        const categoryResults = await this.runAllCategories(context, categoryIds);
        const result = buildAuditResult(pageUrl, categoryResults, CATEGORIES, new Date().toISOString(), 1, 0);
        this.options.onPageComplete?.(pageUrl, result);
        return result;
      }));
      for (const r of results) {
        if (r.status === 'fulfilled') pageResults.push(r.value);
      }
    }

    if (pageResults.length === 0) return this.audit(url);
    return this.aggregateCrawlResults(url, pageResults, startTime);
  }

  /** Follows redirects one at a time, so the rules see each hop and the final address. */
  private async fetchPage(url: string): Promise<{
    finalUrl: string; html: string; headers: Record<string, string>; statusCode: number; redirectChain: RedirectChainEntry[];
  }> {
    const fetchFn = this.options.fetchFn ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeout);
    const redirectChain: RedirectChainEntry[] = [];
    let current = url;

    try {
      for (;;) {
        const response = await fetchFn(current, {
          signal: controller.signal,
          headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en' },
          redirect: 'manual',
        });
        const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
        if (location) {
          redirectChain.push({ url: current, statusCode: response.status });
          await response.body?.cancel();
          const next = new URL(location, current);
          if (!/^https?:$/.test(next.protocol)) throw new Error(`Redirects to an unsupported address: ${next.protocol}`);
          if (redirectChain.length > MAX_REDIRECTS) throw new Error('Too many redirects');
          current = next.href;
          continue;
        }
        const html = await response.text();
        const headers: Record<string, string> = {};
        response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
        return { finalUrl: current, html, headers, statusCode: response.status, redirectChain };
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private buildContext(
    url: string, html: string, $: ReturnType<typeof cheerio.load>,
    headers: Record<string, string>, statusCode: number, redirectChain: RedirectChainEntry[]
  ): AuditContext {
    const parsedUrl: URL = (() => { try { return new URL(url); } catch { return new URL('https://unknown.invalid'); } })();
    const links: LinkInfo[] = [];
    const invalidLinks: InvalidLinkInfo[] = [];
    const specialLinks: SpecialLinkInfo[] = [];

    $('a[href]').each((_, el) => {
      const href = $(el).attr('href') ?? '';
      const text = $(el).text().trim().replace(/\s+/g, ' ');
      const rel = $(el).attr('rel') ?? '';
      if (!href) { invalidLinks.push({ href, text, reason: 'empty' }); return; }
      if (href.startsWith('javascript:')) { invalidLinks.push({ href, text, reason: 'javascript' }); return; }
      if (href.startsWith('tel:')) {
        const val = href.slice(4); specialLinks.push({ type: 'tel', href, value: val, text, isValid: /^\+?[\d\s()-]{7,}$/.test(val) }); return;
      }
      if (href.startsWith('mailto:')) {
        const val = href.slice(7); specialLinks.push({ type: 'mailto', href, value: val, text, isValid: /@/.test(val) }); return;
      }
      let absolute = href;
      try { absolute = new URL(href, url).href; } catch { invalidLinks.push({ href, text, reason: 'malformed' }); return; }
      links.push({ href: absolute, text, isInternal: sameSite(absolute, parsedUrl.href), isNoFollow: rel.includes('nofollow') });
    });

    const images: ImageInfo[] = [];
    $('img').each((_, el) => {
      const src = $(el).attr('src') ?? '';
      const alt = $(el).attr('alt') ?? '';
      images.push({
        src, alt, hasAlt: $(el).is('[alt]'),
        width: $(el).attr('width'), height: $(el).attr('height'),
        isLazyLoaded: $(el).attr('loading') === 'lazy', loading: $(el).attr('loading'),
      });
    });

    const isNamed = (el: Parameters<typeof $>[0]) => !!($(el).attr('aria-label') || $(el).attr('aria-labelledby'));

    const figures: FigureInfo[] = [];
    $('figure').each((_, el) => {
      const cap = $(el).find('figcaption');
      figures.push({ hasFigcaption: cap.length > 0, imageCount: $(el).find('img').length, captionText: cap.text().trim() || undefined, hasAccessibleName: isNamed(el) });
    });

    const inlineSvgs: InlineSvgInfo[] = [];
    $('svg').each((_, el) => {
      const markup = $.html(el);
      const control = $(el).closest('a, button');
      const hasNamedControl = control.length > 0 && (isNamed(control) || !!control.attr('title') || control.text().trim().length > 0);
      inlineSvgs.push({
        sizeBytes: markup.length, hasViewBox: !!$(el).attr('viewBox'),
        hasTitle: $(el).find('title').length > 0 || isNamed(el),
        isDecorative: hasNamedControl || $(el).closest('[aria-hidden="true"], [role="presentation"], [role="none"], [hidden]').length > 0,
        snippet: markup.slice(0, 100),
      });
    });

    const pictureElements: PictureElementInfo[] = [];
    $('picture').each((_, el) => {
      const sources = $(el).find('source');
      const img = $(el).find('img');
      pictureElements.push({
        hasImgFallback: img.length > 0, sourceCount: sources.length,
        imgSrc: img.attr('src'),
        sourceTypes: sources.map((_, s) => $(s).attr('type') ?? '').get() as string[],
      });
    });

    return {
      url, html, $, headers, statusCode, responseTime: 0, cwv: {},
      links, images, invalidLinks, specialLinks, figures, inlineSvgs, pictureElements,
      redirectChain,
    };
  }

  /** robots.txt, sitemap and llms.txt. Best effort: anything missing stays undefined. */
  private async fetchSiteFiles(url: string): Promise<SiteFiles> {
    const { origin } = new URL(url);
    const [robotsTxt, llmsTxt] = await Promise.all([
      this.tryFetchText(`${origin}/robots.txt`),
      this.tryFetchText(`${origin}/llms.txt`),
    ]);
    const declared = this.extractSitemapUrl(robotsTxt ?? '', origin);
    const sitemap = (declared && await this.tryFetchText(declared)) || await this.tryFetchText(`${origin}/sitemap.xml`);
    return {
      robotsTxtContent: robotsTxt ?? undefined,
      aiCrawlerRules: this.parseAiCrawlerRules(robotsTxt),
      sitemapContent: sitemap ?? undefined,
      sitemapUrls: sitemap ? this.extractSitemapUrls(sitemap) : undefined,
      llmsTxtContent: llmsTxt ?? undefined,
    };
  }

  private parseAiCrawlerRules(robotsTxt: string | null): Record<string, 'allowed' | 'blocked' | 'unknown'> {
    return Object.fromEntries(AI_CRAWLERS.map((bot) => [
      bot,
      !robotsTxt ? 'unknown' : isAllowedByRobots(robotsTxt, bot) ? 'allowed' : 'blocked',
    ]));
  }

  private extractSitemapUrl(robotsTxt: string, origin: string): string | null {
    const match = robotsTxt.match(/^\s*sitemap:\s*(\S+)/im);
    try { return match ? new URL(match[1], origin).href : null; } catch { return null; }
  }

  private extractSitemapUrls(sitemapXml: string): string[] {
    const matches = sitemapXml.match(/<loc>[\s\S]*?<\/loc>/gi) ?? [];
    return matches.map((m) => m.replace(/<\/?loc>|<!\[CDATA\[|\]\]>/gi, '').trim()).slice(0, 500);
  }

  /** The text of a file, or null when it is missing. */
  private async tryFetchText(url: string): Promise<string | null> {
    try {
      const fetchFn = this.options.fetchFn ?? fetch;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetchFn(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT } });
        if (!res.ok) return null;
        const text = await res.text();
        // Many sites answer any address with a web page, so a page here means the file is missing.
        return /^\s*(?:<!--[\s\S]*?-->\s*)*<(?:!doctype\s+html|html|head|body)\b/i.test(text) ? null : text;
      } finally { clearTimeout(timer); }
    } catch { return null; }
  }

  private discoverLinks(context: AuditContext, queue: string[], origin: string, visited: Set<string>): void {
    for (const link of context.links) {
      if (link.isInternal) {
        try {
          const u = new URL(link.href);
          u.hash = '';
          if (!visited.has(u.href) && !queue.includes(u.href) && u.origin === origin && !u.pathname.match(/\.(pdf|jpg|jpeg|png|gif|svg|css|js|xml|txt|zip)$/i)) {
            queue.push(u.href);
          }
        } catch { /* skip */ }
      }
    }
  }

  private getSelectedCategories(): string[] {
    const selected = this.options.categories;
    if (!selected || selected.length === 0) return CATEGORIES.map((c) => c.id);
    return selected.filter((id) => CATEGORY_MAP.has(id));
  }

  private async runAllCategories(context: AuditContext, categoryIds: string[]): Promise<CategoryResult[]> {
    const results: CategoryResult[] = [];
    for (const categoryId of categoryIds) {
      const category = CATEGORY_MAP.get(categoryId);
      if (!category) continue;
      this.options.onCategoryStart?.(categoryId, category.name);
      const rules = getRulesByCategory(categoryId);
      const ruleResults = await Promise.all(
        rules.map(async (rule) => {
          try {
            const result = await rule.run(context);
            const weighted = { ...result, ruleWeight: rule.weight };
            this.options.onRuleComplete?.(rule.id, weighted);
            return weighted;
          } catch (err) {
            const errorResult = { ruleId: rule.id, status: 'warn' as const, message: `Rule error: ${err instanceof Error ? err.message : 'unknown'}`, score: 50, ruleWeight: rule.weight };
            this.options.onRuleComplete?.(rule.id, errorResult);
            return errorResult;
          }
        })
      );
      const categoryResult = buildCategoryResult(categoryId, ruleResults);
      this.options.onCategoryComplete?.(categoryId, category.name, categoryResult);
      results.push(categoryResult);
    }
    return results;
  }

  private aggregateCrawlResults(url: string, pageResults: AuditResult[], startTime: number): AuditResult {
    const categoryMap = new Map<string, CategoryResult[]>();
    for (const page of pageResults) {
      for (const cat of page.categoryResults) {
        if (!categoryMap.has(cat.categoryId)) categoryMap.set(cat.categoryId, []);
        categoryMap.get(cat.categoryId)!.push(cat);
      }
    }
    const aggregated: CategoryResult[] = [];
    for (const [categoryId, catResults] of categoryMap) {
      const allRuleResults = catResults.flatMap((r) => r.results);
      aggregated.push(buildCategoryResult(categoryId, allRuleResults));
    }
    return buildAuditResult(url, aggregated, CATEGORIES, new Date().toISOString(), pageResults.length, Date.now() - startTime);
  }
}

export function createAuditor(options: AuditorOptions = {}): Auditor {
  return new Auditor(options);
}
