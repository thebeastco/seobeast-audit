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

const DEFAULT_TIMEOUT = 15_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; seobeast-audit/0.1; +https://seobeast.co/audit)';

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
    const { html, headers, statusCode, redirectChain } = await this.fetchPage(url);
    const $ = cheerio.load(html);
    const context = this.buildContext(url, html, $, headers, statusCode, redirectChain);
    await this.enrichContext(context, url);
    const categoryIds = this.getSelectedCategories();
    const categoryResults = await this.runAllCategories(context, categoryIds);
    return buildAuditResult(url, categoryResults, CATEGORIES, new Date().toISOString(), 1, Date.now() - startTime);
  }

  async auditWithCrawl(url: string, maxPages = 10, concurrency = 3): Promise<AuditResult> {
    const startTime = Date.now();
    const origin = new URL(url).origin;
    const visited = new Set<string>();
    const queue = [url];
    const pageResults: AuditResult[] = [];
    const robotsTxt = await this.tryFetchText(`${origin}/robots.txt`);
    const sitemapUrl = robotsTxt ? this.extractSitemapUrl(robotsTxt) : null;
    const sitemapContent = sitemapUrl ? await this.tryFetchText(sitemapUrl) : null;

    while (queue.length > 0 && visited.size < maxPages) {
      const batch = queue.splice(0, concurrency).filter((u) => !visited.has(u));
      if (batch.length === 0) continue;
      batch.forEach((u) => visited.add(u));
      const results = await Promise.allSettled(batch.map(async (pageUrl) => {
        const { html, headers, statusCode, redirectChain } = await this.fetchPage(pageUrl);
        const $ = cheerio.load(html);
        const context = this.buildContext(pageUrl, html, $, headers, statusCode, redirectChain);
        context.robotsTxtContent = robotsTxt ?? undefined;
        context.sitemapContent = sitemapContent ?? undefined;
        context.aiCrawlerRules = this.parseAiCrawlerRules(robotsTxt);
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

  private async fetchPage(url: string): Promise<{
    html: string; headers: Record<string, string>; statusCode: number; redirectChain: RedirectChainEntry[];
  }> {
    const fetchFn = this.options.fetchFn ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeout);
    const redirectChain: RedirectChainEntry[] = [];

    try {
      const response = await fetchFn(url, {
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en' },
        redirect: 'follow',
      });
      const html = await response.text();
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
      return { html, headers, statusCode: response.status, redirectChain };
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
      links.push({ href: absolute, text, isInternal: new URL(absolute).origin === parsedUrl.origin, isNoFollow: rel.includes('nofollow') });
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

    const figures: FigureInfo[] = [];
    $('figure').each((_, el) => {
      const cap = $(el).find('figcaption');
      figures.push({ hasFigcaption: cap.length > 0, imageCount: $(el).find('img').length, captionText: cap.text().trim() || undefined });
    });

    const inlineSvgs: InlineSvgInfo[] = [];
    $('svg').each((_, el) => {
      const markup = $.html(el);
      inlineSvgs.push({ sizeBytes: markup.length, hasViewBox: !!$(el).attr('viewBox'), hasTitle: $(el).find('title').length > 0, snippet: markup.slice(0, 100) });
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

  private async enrichContext(context: AuditContext, url: string): Promise<void> {
    try {
      const origin = new URL(url).origin;
      context.robotsTxtContent = await this.tryFetchText(`${origin}/robots.txt`) ?? undefined;
      context.aiCrawlerRules = this.parseAiCrawlerRules(context.robotsTxtContent);
      const sitemapUrl = context.robotsTxtContent ? this.extractSitemapUrl(context.robotsTxtContent) : `${origin}/sitemap.xml`;
      if (sitemapUrl) {
        context.sitemapContent = await this.tryFetchText(sitemapUrl) ?? undefined;
        if (context.sitemapContent) {
          context.sitemapUrls = this.extractSitemapUrls(context.sitemapContent);
        }
      }
      context.llmsTxtContent = await this.tryFetchText(`${origin}/llms.txt`) ?? undefined;
    } catch { /* enrichment is best-effort */ }
  }

  private parseAiCrawlerRules(robotsTxt: string | null | undefined): Record<string, 'allowed' | 'blocked' | 'unknown'> {
    const crawlers = ['gptbot', 'claudebot', 'anthropic-ai', 'perplexitybot', 'oai-searchbot'];
    const result: Record<string, 'allowed' | 'blocked' | 'unknown'> = {};
    if (!robotsTxt) { crawlers.forEach((c) => (result[c] = 'unknown')); return result; }
    const lines = robotsTxt.split('\n').map((l) => l.trim());
    let currentAgents: string[] = [];
    let disallowsRoot = false;
    for (const line of lines) {
      if (!line || line.startsWith('#')) { currentAgents = []; disallowsRoot = false; continue; }
      const [key, ...rest] = line.split(':');
      const value = rest.join(':').trim();
      if (key.toLowerCase() === 'user-agent') currentAgents.push(value.toLowerCase());
      else if (key.toLowerCase() === 'disallow' && (value === '/' || value === '/*')) disallowsRoot = true;
    }
    crawlers.forEach((c) => (result[c] = 'allowed'));
    return result;
  }

  private extractSitemapUrl(robotsTxt: string): string | null {
    const match = robotsTxt.match(/^sitemap:\s*(.+)$/im);
    return match?.[1]?.trim() ?? null;
  }

  private extractSitemapUrls(sitemapXml: string): string[] {
    const matches = sitemapXml.match(/<loc>(.*?)<\/loc>/gi) ?? [];
    return matches.map((m) => m.replace(/<\/?loc>/g, '').trim()).slice(0, 500);
  }

  private async tryFetchText(url: string): Promise<string | null> {
    try {
      const fetchFn = this.options.fetchFn ?? fetch;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetchFn(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT } });
        if (!res.ok) return null;
        return await res.text();
      } finally { clearTimeout(timer); }
    } catch { return null; }
  }

  private discoverLinks(context: AuditContext, queue: string[], origin: string, visited: Set<string>): void {
    for (const link of context.links) {
      if (link.isInternal && !visited.has(link.href)) {
        try {
          const u = new URL(link.href);
          if (u.origin === origin && !u.pathname.match(/\.(pdf|jpg|jpeg|png|gif|svg|css|js|xml|txt|zip)$/i)) {
            queue.push(link.href);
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
