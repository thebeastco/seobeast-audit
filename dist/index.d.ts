import { CheerioAPI } from 'cheerio';

type RuleStatus = 'pass' | 'warn' | 'fail';
interface CategoryDefinition {
    id: string;
    name: string;
    description: string;
    weight: number;
}
interface CoreWebVitals {
    lcp?: number;
    inp?: number;
    cls?: number;
    ttfb?: number;
    fcp?: number;
}
interface LinkInfo {
    href: string;
    text: string;
    isInternal: boolean;
    isNoFollow: boolean;
    statusCode?: number;
}
interface ImageInfo {
    src: string;
    alt: string;
    hasAlt: boolean;
    width?: string;
    height?: string;
    isLazyLoaded: boolean;
    loading?: string;
}
interface InvalidLinkInfo {
    href: string;
    reason: 'empty' | 'javascript' | 'malformed';
    text: string;
}
interface SpecialLinkInfo {
    type: 'tel' | 'mailto';
    href: string;
    value: string;
    text: string;
    isValid: boolean;
    issue?: string;
}
interface FigureInfo {
    hasFigcaption: boolean;
    imageCount: number;
    captionText?: string;
}
interface InlineSvgInfo {
    sizeBytes: number;
    hasViewBox: boolean;
    hasTitle: boolean;
    snippet: string;
}
interface PictureElementInfo {
    hasImgFallback: boolean;
    sourceCount: number;
    imgSrc?: string;
    sourceTypes: string[];
}
interface RedirectChainEntry {
    url: string;
    statusCode: number;
}
interface AuditContext {
    url: string;
    html: string;
    $: CheerioAPI;
    headers: Record<string, string>;
    statusCode: number;
    responseTime: number;
    cwv: CoreWebVitals;
    links: LinkInfo[];
    images: ImageInfo[];
    invalidLinks: InvalidLinkInfo[];
    specialLinks: SpecialLinkInfo[];
    figures: FigureInfo[];
    inlineSvgs: InlineSvgInfo[];
    pictureElements: PictureElementInfo[];
    robotsTxtContent?: string;
    sitemapContent?: string;
    sitemapUrls?: string[];
    redirectChain?: RedirectChainEntry[];
    aiCrawlerRules?: Record<string, 'allowed' | 'blocked' | 'unknown'>;
    llmsTxtContent?: string;
}
interface RuleResult {
    ruleId: string;
    status: RuleStatus;
    message: string;
    details?: Record<string, unknown>;
    score: number;
    ruleWeight?: number;
}
interface AuditRule {
    id: string;
    name: string;
    description: string;
    category: string;
    weight: number;
    run: (context: AuditContext) => RuleResult | Promise<RuleResult>;
}
interface CategoryResult {
    categoryId: string;
    score: number;
    passCount: number;
    warnCount: number;
    failCount: number;
    results: RuleResult[];
}
interface AuditResult {
    url: string;
    overallScore: number;
    grade: 'A' | 'B' | 'C' | 'D' | 'F';
    categoryResults: CategoryResult[];
    timestamp: string;
    crawledPages: number;
    durationMs: number;
}
interface AuditorOptions {
    categories?: string[];
    timeout?: number;
    fetchFn?: (url: string, options?: RequestInit) => Promise<Response>;
    measureCwv?: boolean;
    onCategoryStart?: OnCategoryStartCallback;
    onCategoryComplete?: OnCategoryCompleteCallback;
    onRuleComplete?: OnRuleCompleteCallback;
    onPageComplete?: OnPageCompleteCallback;
}
type OnCategoryStartCallback = (id: string, name: string) => void;
type OnCategoryCompleteCallback = (id: string, name: string, result: CategoryResult) => void;
type OnRuleCompleteCallback = (ruleId: string, result: RuleResult) => void;
type OnPageCompleteCallback = (url: string, result: AuditResult) => void;

declare class Auditor {
    private readonly options;
    constructor(options?: AuditorOptions);
    audit(url: string): Promise<AuditResult>;
    auditWithCrawl(url: string, maxPages?: number, concurrency?: number): Promise<AuditResult>;
    private fetchPage;
    private buildContext;
    private enrichContext;
    private parseAiCrawlerRules;
    private extractSitemapUrl;
    private extractSitemapUrls;
    private tryFetchText;
    private discoverLinks;
    private getSelectedCategories;
    private runAllCategories;
    private aggregateCrawlResults;
}
declare function createAuditor(options?: AuditorOptions): Auditor;

declare function defineRule(rule: AuditRule): AuditRule;
declare function pass(ruleId: string, message: string, details?: Record<string, unknown>): RuleResult;
declare function warn(ruleId: string, message: string, details?: Record<string, unknown>): RuleResult;
declare function fail(ruleId: string, message: string, details?: Record<string, unknown>): RuleResult;

declare function registerRule(rule: AuditRule): void;
declare function getAllRules(): AuditRule[];
declare function getRulesByCategory(categoryId: string): AuditRule[];
declare function getRuleById(ruleId: string): AuditRule | undefined;
declare function getRuleCount(): number;

declare const CATEGORIES: CategoryDefinition[];
declare const CATEGORY_MAP: Map<string, CategoryDefinition>;

declare function gradeFromScore(score: number): 'A' | 'B' | 'C' | 'D' | 'F';
declare function calculateCategoryScore(results: RuleResult[]): number;
declare function calculateOverallScore(categoryResults: CategoryResult[], categories: CategoryDefinition[]): number;
declare function buildCategoryResult(categoryId: string, ruleResults: RuleResult[]): CategoryResult;
declare function buildAuditResult(url: string, categoryResults: CategoryResult[], categories: CategoryDefinition[], timestamp: string, crawledPages?: number, durationMs?: number): AuditResult;

export { type AuditContext, type AuditResult, type AuditRule, Auditor, type AuditorOptions, CATEGORIES, CATEGORY_MAP, type CategoryDefinition, type CategoryResult, type CoreWebVitals, type FigureInfo, type ImageInfo, type InlineSvgInfo, type InvalidLinkInfo, type LinkInfo, type OnCategoryCompleteCallback, type OnCategoryStartCallback, type OnPageCompleteCallback, type OnRuleCompleteCallback, type PictureElementInfo, type RedirectChainEntry, type RuleResult, type RuleStatus, type SpecialLinkInfo, buildAuditResult, buildCategoryResult, calculateCategoryScore, calculateOverallScore, createAuditor, defineRule, fail, getAllRules, getRuleById, getRuleCount, getRulesByCategory, gradeFromScore, pass, registerRule, warn };
