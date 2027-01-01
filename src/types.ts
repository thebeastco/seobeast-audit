import type { CheerioAPI } from 'cheerio';

export type RuleStatus = 'pass' | 'warn' | 'fail';

export interface CategoryDefinition {
  id: string;
  name: string;
  description: string;
  weight: number;
}

export interface CoreWebVitals {
  lcp?: number;
  inp?: number;
  cls?: number;
  ttfb?: number;
  fcp?: number;
}

export interface LinkInfo {
  href: string;
  text: string;
  isInternal: boolean;
  isNoFollow: boolean;
  statusCode?: number;
}

export interface ImageInfo {
  src: string;
  alt: string;
  hasAlt: boolean;
  width?: string;
  height?: string;
  isLazyLoaded: boolean;
  loading?: string;
}

export interface InvalidLinkInfo {
  href: string;
  reason: 'empty' | 'javascript' | 'malformed';
  text: string;
}

export interface SpecialLinkInfo {
  type: 'tel' | 'mailto';
  href: string;
  value: string;
  text: string;
  isValid: boolean;
  issue?: string;
}

export interface FigureInfo {
  hasFigcaption: boolean;
  /** Named by aria-label or aria-labelledby. */
  hasAccessibleName?: boolean;
  imageCount: number;
  captionText?: string;
}

export interface InlineSvgInfo {
  sizeBytes: number;
  hasViewBox: boolean;
  /** Has a <title>, aria-label or aria-labelledby. */
  hasTitle: boolean;
  /** Hidden from screen readers, or inside a link or button that already has a name. */
  isDecorative?: boolean;
  snippet: string;
}

export interface PictureElementInfo {
  hasImgFallback: boolean;
  sourceCount: number;
  imgSrc?: string;
  sourceTypes: string[];
}

export interface RedirectChainEntry {
  url: string;
  statusCode: number;
}

export interface AuditContext {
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

export interface RuleResult {
  ruleId: string;
  status: RuleStatus;
  message: string;
  details?: Record<string, unknown>;
  score: number;
  ruleWeight?: number;
}

export interface AuditRule {
  id: string;
  name: string;
  description: string;
  category: string;
  weight: number;
  run: (context: AuditContext) => RuleResult | Promise<RuleResult>;
}

export interface CategoryResult {
  categoryId: string;
  score: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  results: RuleResult[];
}

export interface AuditResult {
  url: string;
  overallScore: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  categoryResults: CategoryResult[];
  timestamp: string;
  crawledPages: number;
  durationMs: number;
}

export interface AuditorOptions {
  categories?: string[];
  timeout?: number;
  fetchFn?: (url: string, options?: RequestInit) => Promise<Response>;
  measureCwv?: boolean;
  onCategoryStart?: OnCategoryStartCallback;
  onCategoryComplete?: OnCategoryCompleteCallback;
  onRuleComplete?: OnRuleCompleteCallback;
  onPageComplete?: OnPageCompleteCallback;
}

export type OnCategoryStartCallback = (id: string, name: string) => void;
export type OnCategoryCompleteCallback = (id: string, name: string, result: CategoryResult) => void;
export type OnRuleCompleteCallback = (ruleId: string, result: RuleResult) => void;
export type OnPageCompleteCallback = (url: string, result: AuditResult) => void;
