// src/auditor.ts
import * as cheerio from "cheerio";

// src/rules/categories.ts
var CATEGORIES = [
  { id: "core", name: "Core SEO", description: "Title, description, headings, canonical, viewport", weight: 14 },
  { id: "performance", name: "Performance", description: "Render-blocking resources, lazy loading, fonts, third-party scripts", weight: 10 },
  { id: "content", name: "Content", description: "Word count, headings, thin content, readability", weight: 10 },
  { id: "technical", name: "Technical SEO", description: "Doctype, lang, charset, heading hierarchy, URL canonicals", weight: 7 },
  { id: "crawl", name: "Crawlability", description: "robots.txt, sitemap, noindex, crawl directives", weight: 9 },
  { id: "links", name: "Links", description: "Internal links, anchor text, nofollow, external links", weight: 4 },
  { id: "security", name: "Security", description: "HTTPS, HSTS, CSP, security headers", weight: 3 },
  { id: "schema", name: "Structured Data", description: "JSON-LD schemas, Organization, Article, Breadcrumb", weight: 9 },
  { id: "aeo", name: "AEO Readiness", description: "AI crawler access, llms.txt, passage citability", weight: 5 },
  { id: "images", name: "Images", description: "Alt text, dimensions, lazy load, modern formats", weight: 5 },
  { id: "eeat", name: "E-E-A-T", description: "Author, dates, about page, contact, citations", weight: 6 },
  { id: "social", name: "Social", description: "Open Graph tags, Twitter Card", weight: 5 },
  { id: "mobile", name: "Mobile", description: "Viewport, font size, tap targets", weight: 3 },
  { id: "a11y", name: "Accessibility", description: "Heading order, form labels, landmark regions, link purpose", weight: 2 },
  { id: "url", name: "URL Structure", description: "URL length, special chars, keyword presence", weight: 2 },
  { id: "redirect", name: "Redirects", description: "Redirect chains, HTTPS enforcement, www consistency", weight: 2 },
  { id: "js", name: "JavaScript", description: "Render-blocking JS, CSR detection", weight: 1 },
  { id: "i18n", name: "Internationalization", description: "lang attribute, hreflang, charset declaration", weight: 1 },
  { id: "htmlval", name: "HTML Validation", description: "Doctype, charset placement, duplicate declarations", weight: 1 },
  { id: "legal", name: "Legal", description: "Privacy policy, cookie notice, terms of service", weight: 1 }
];
var CATEGORY_MAP = new Map(
  CATEGORIES.map((c) => [c.id, c])
);

// src/rules/registry.ts
var rules = /* @__PURE__ */ new Map();
function registerRule(rule) {
  if (rules.has(rule.id)) {
    throw new Error(`Duplicate rule ID: "${rule.id}" is already registered.`);
  }
  rules.set(rule.id, rule);
}
function getAllRules() {
  return Array.from(rules.values());
}
function getRulesByCategory(categoryId) {
  return Array.from(rules.values()).filter((r) => r.category === categoryId);
}
function getRuleById(ruleId) {
  return rules.get(ruleId);
}
function getRuleCount() {
  return rules.size;
}

// src/scoring.ts
var STATUS_SCORES = { pass: 100, warn: 50, fail: 0 };
function gradeFromScore(score) {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 50) return "D";
  return "F";
}
function calculateCategoryScore(results) {
  if (results.length === 0) return 0;
  let totalScore = 0;
  let totalWeight = 0;
  for (const result of results) {
    const statusScore = STATUS_SCORES[result.status];
    const weight = result.ruleWeight ?? 1;
    totalScore += statusScore * weight;
    totalWeight += weight;
  }
  return totalWeight === 0 ? 0 : Math.round(totalScore / totalWeight);
}
function calculateOverallScore(categoryResults, categories) {
  if (categoryResults.length === 0) return 0;
  const weightMap = new Map(categories.map((c) => [c.id, c.weight]));
  let totalWeightedScore = 0;
  let totalWeight = 0;
  for (const result of categoryResults) {
    const weight = weightMap.get(result.categoryId) ?? 0;
    if (weight > 0) {
      totalWeightedScore += result.score * weight;
      totalWeight += weight;
    }
  }
  return totalWeight === 0 ? 0 : Math.round(totalWeightedScore / totalWeight);
}
function buildCategoryResult(categoryId, ruleResults) {
  let passCount = 0, warnCount = 0, failCount = 0;
  for (const r of ruleResults) {
    if (r.status === "pass") passCount++;
    else if (r.status === "warn") warnCount++;
    else failCount++;
  }
  return { categoryId, score: calculateCategoryScore(ruleResults), passCount, warnCount, failCount, results: ruleResults };
}
function buildAuditResult(url, categoryResults, categories, timestamp, crawledPages = 1, durationMs = 0) {
  const overallScore = calculateOverallScore(categoryResults, categories);
  return { url, overallScore, grade: gradeFromScore(overallScore), categoryResults, timestamp, crawledPages, durationMs };
}

// src/rules/define-rule.ts
function validateRule(rule) {
  const errors = [];
  if (!rule.id || typeof rule.id !== "string") errors.push('Rule must have a string "id"');
  if (!rule.name || typeof rule.name !== "string") errors.push('Rule must have a string "name"');
  if (!rule.description || typeof rule.description !== "string") errors.push('Rule must have a string "description"');
  if (!rule.category || typeof rule.category !== "string") errors.push('Rule must have a string "category"');
  if (typeof rule.weight !== "number" || rule.weight < 0 || rule.weight > 100) errors.push("Rule weight must be 0\u2013100");
  if (typeof rule.run !== "function") errors.push('Rule must have a "run" function');
  if (errors.length > 0) throw new Error(`Invalid rule:
 - ${errors.join("\n - ")}`);
}
function defineRule(rule) {
  validateRule(rule);
  return rule;
}
function pass(ruleId, message, details) {
  return { ruleId, status: "pass", message, score: 100, ...details && { details } };
}
function warn(ruleId, message, details) {
  return { ruleId, status: "warn", message, score: 50, ...details && { details } };
}
function fail(ruleId, message, details) {
  return { ruleId, status: "fail", message, score: 0, ...details && { details } };
}

// src/rules/core.ts
var TITLE_MIN = 40;
var TITLE_MAX = 65;
var DESC_MIN = 110;
var DESC_MAX = 160;
registerRule(defineRule({
  id: "core-title-present",
  name: "Title Tag Present",
  description: "Checks that a <title> tag exists in the document head",
  category: "core",
  weight: 10,
  run: ({ $ }) => {
    const el = $("title").first();
    if (!el.length) return fail("core-title-present", "No <title> tag found");
    if (!el.text().trim()) return fail("core-title-present", "Title tag is empty");
    return pass("core-title-present", "Title tag present", { title: el.text().trim() });
  }
}));
registerRule(defineRule({
  id: "core-title-length",
  name: "Title Tag Length",
  description: `Title should be ${TITLE_MIN}\u2013${TITLE_MAX} characters`,
  category: "core",
  weight: 8,
  run: ({ $ }) => {
    const title = $("title").first().text().trim();
    if (!title) return fail("core-title-length", "No title to measure");
    if (title.length < TITLE_MIN) return warn("core-title-length", `Title too short: ${title.length} chars (min ${TITLE_MIN})`, { length: title.length });
    if (title.length > TITLE_MAX) return warn("core-title-length", `Title too long: ${title.length} chars (max ${TITLE_MAX}) \u2014 may be truncated in SERPs`, { length: title.length });
    return pass("core-title-length", `Title length optimal: ${title.length} chars`, { length: title.length });
  }
}));
registerRule(defineRule({
  id: "core-title-keyword-in-h1",
  name: "Title and H1 Content Overlap",
  description: "Title and H1 should share meaningful keywords",
  category: "core",
  weight: 5,
  run: ({ $ }) => {
    const title = $("title").first().text().trim().toLowerCase();
    const h1 = $("h1").first().text().trim().toLowerCase();
    if (!title || !h1) return warn("core-title-keyword-in-h1", "Cannot check overlap \u2014 title or H1 missing");
    const titleWords = new Set(title.split(/\s+/).filter((w) => w.length > 3));
    const overlap = h1.split(/\s+/).some((w) => titleWords.has(w));
    if (!overlap) return warn("core-title-keyword-in-h1", "Title and H1 share no common keywords \u2014 potential mismatch");
    return pass("core-title-keyword-in-h1", "Title and H1 share keywords");
  }
}));
registerRule(defineRule({
  id: "core-description-present",
  name: "Meta Description Present",
  description: "Checks for a meta description tag",
  category: "core",
  weight: 8,
  run: ({ $ }) => {
    const desc = $('meta[name="description"]').attr("content")?.trim();
    if (!desc) return fail("core-description-present", "Meta description missing \u2014 SERP snippet will be auto-generated");
    return pass("core-description-present", "Meta description present", { description: desc });
  }
}));
registerRule(defineRule({
  id: "core-description-length",
  name: "Meta Description Length",
  description: `Description should be ${DESC_MIN}\u2013${DESC_MAX} characters`,
  category: "core",
  weight: 6,
  run: ({ $ }) => {
    const desc = $('meta[name="description"]').attr("content")?.trim();
    if (!desc) return fail("core-description-length", "No description to measure");
    if (desc.length < DESC_MIN) return warn("core-description-length", `Description too short: ${desc.length} chars (min ${DESC_MIN})`, { length: desc.length });
    if (desc.length > DESC_MAX) return warn("core-description-length", `Description too long: ${desc.length} chars (max ${DESC_MAX}) \u2014 will be truncated`, { length: desc.length });
    return pass("core-description-length", `Description length optimal: ${desc.length} chars`, { length: desc.length });
  }
}));
registerRule(defineRule({
  id: "core-description-unique",
  name: "Description Differs from Title",
  description: "Meta description should not duplicate the title",
  category: "core",
  weight: 4,
  run: ({ $ }) => {
    const title = $("title").first().text().trim().toLowerCase();
    const desc = $('meta[name="description"]').attr("content")?.trim().toLowerCase();
    if (!title || !desc) return warn("core-description-unique", "Cannot check \u2014 title or description missing");
    if (title === desc) return fail("core-description-unique", "Description is identical to title");
    if (desc.startsWith(title)) return warn("core-description-unique", "Description begins with title text \u2014 add unique value");
    return pass("core-description-unique", "Title and description are distinct");
  }
}));
registerRule(defineRule({
  id: "core-h1-present",
  name: "H1 Tag Present",
  description: "Page should have exactly one H1 heading",
  category: "core",
  weight: 9,
  run: ({ $ }) => {
    const h1s = $("h1");
    if (h1s.length === 0) return fail("core-h1-present", "No H1 tag found \u2014 primary topic is unclear to search engines");
    return pass("core-h1-present", "H1 tag present", { h1: h1s.first().text().trim() });
  }
}));
registerRule(defineRule({
  id: "core-h1-single",
  name: "Single H1 Tag",
  description: "Page should have only one H1 tag",
  category: "core",
  weight: 6,
  run: ({ $ }) => {
    const count = $("h1").length;
    if (count === 0) return warn("core-h1-single", "No H1 found");
    if (count > 1) return warn("core-h1-single", `${count} H1 tags found \u2014 only one recommended per page`, { count });
    return pass("core-h1-single", "Single H1 tag");
  }
}));
registerRule(defineRule({
  id: "core-h1-content",
  name: "H1 Not Empty",
  description: "H1 tag should contain descriptive text",
  category: "core",
  weight: 5,
  run: ({ $ }) => {
    const h1 = $("h1").first();
    if (!h1.length) return fail("core-h1-content", "No H1 found");
    const text = h1.text().trim();
    if (!text) return fail("core-h1-content", "H1 tag is empty");
    if (text.length < 10) return warn("core-h1-content", `H1 is very short: "${text}"`);
    return pass("core-h1-content", `H1: "${text.slice(0, 60)}"`);
  }
}));
registerRule(defineRule({
  id: "core-h2-present",
  name: "H2 Tags Present",
  description: "Page should use H2 headings to organize content",
  category: "core",
  weight: 3,
  run: ({ $ }) => {
    const count = $("h2").length;
    if (count === 0) return warn("core-h2-present", "No H2 tags \u2014 content structure may be unclear");
    return pass("core-h2-present", `${count} H2 tag${count > 1 ? "s" : ""} present`, { count });
  }
}));
registerRule(defineRule({
  id: "core-canonical-present",
  name: "Canonical Tag Present",
  description: "Page should have a canonical link element",
  category: "core",
  weight: 7,
  run: ({ $ }) => {
    const canonical = $('link[rel="canonical"]').attr("href");
    if (!canonical) return warn("core-canonical-present", "No canonical tag \u2014 duplicate content risk");
    return pass("core-canonical-present", "Canonical tag present", { canonical });
  }
}));
registerRule(defineRule({
  id: "core-canonical-valid",
  name: "Canonical URL Valid",
  description: "Canonical should be an absolute, valid URL",
  category: "core",
  weight: 5,
  run: ({ $ }) => {
    const canonical = $('link[rel="canonical"]').attr("href");
    if (!canonical) return warn("core-canonical-valid", "No canonical to validate");
    try {
      const u = new URL(canonical);
      if (!["http:", "https:"].includes(u.protocol)) return fail("core-canonical-valid", `Canonical uses unexpected protocol: ${u.protocol}`);
      return pass("core-canonical-valid", "Canonical is a valid absolute URL", { canonical });
    } catch {
      return fail("core-canonical-valid", `Canonical is not a valid URL: "${canonical}"`);
    }
  }
}));
registerRule(defineRule({
  id: "core-viewport-present",
  name: "Viewport Meta Tag",
  description: "Viewport meta tag required for mobile rendering",
  category: "core",
  weight: 7,
  run: ({ $ }) => {
    const content = $('meta[name="viewport"]').attr("content");
    if (!content) return fail("core-viewport-present", "Viewport meta tag missing \u2014 page will not render correctly on mobile");
    if (!content.includes("width=device-width")) return warn("core-viewport-present", "Viewport missing width=device-width", { content });
    return pass("core-viewport-present", "Viewport configured", { content });
  }
}));
registerRule(defineRule({
  id: "core-favicon-present",
  name: "Favicon Present",
  description: "Site should have a favicon linked",
  category: "core",
  weight: 2,
  run: ({ $ }) => {
    const rel = $('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    if (rel.length === 0) return warn("core-favicon-present", "No favicon linked in <head>");
    return pass("core-favicon-present", "Favicon linked");
  }
}));
registerRule(defineRule({
  id: "core-robots-meta",
  name: "No Accidental Noindex",
  description: "Meta robots should not block indexing unintentionally",
  category: "core",
  weight: 8,
  run: ({ $ }) => {
    const content = $('meta[name="robots"]').attr("content")?.toLowerCase() ?? "";
    if (content.includes("noindex")) {
      return fail("core-robots-meta", "Page has meta robots noindex \u2014 not indexable by search engines", { content });
    }
    return pass("core-robots-meta", content ? `Meta robots: ${content}` : "No restrictive meta robots found");
  }
}));

// src/rules/performance.ts
registerRule(defineRule({
  id: "perf-render-blocking-scripts",
  name: "Render-Blocking Scripts",
  description: "Scripts in <head> should use async or defer",
  category: "performance",
  weight: 12,
  run: ({ $ }) => {
    const blocking = [];
    $("head script[src]").each((_, el) => {
      const $el = $(el);
      if (!$el.attr("async") && !$el.attr("defer") && !$el.attr("type")?.includes("module")) {
        blocking.push($el.attr("src") ?? "");
      }
    });
    if (blocking.length === 0) return pass("perf-render-blocking-scripts", "No render-blocking scripts in <head>");
    if (blocking.length <= 2) return warn("perf-render-blocking-scripts", `${blocking.length} render-blocking script${blocking.length > 1 ? "s" : ""} in <head> \u2014 add async or defer`, { scripts: blocking });
    return fail("perf-render-blocking-scripts", `${blocking.length} render-blocking scripts in <head> \u2014 LCP will be delayed`, { scripts: blocking });
  }
}));
registerRule(defineRule({
  id: "perf-render-blocking-styles",
  name: "Render-Blocking Stylesheets",
  description: "Non-critical CSS should be deferred",
  category: "performance",
  weight: 8,
  run: ({ $ }) => {
    const stylesheets = [];
    $('head link[rel="stylesheet"]').each((_, el) => {
      const href = $(el).attr("href") ?? "";
      const media = $(el).attr("media");
      if (!media || media === "all" || media === "screen") {
        stylesheets.push(href);
      }
    });
    if (stylesheets.length > 4) {
      return warn("perf-render-blocking-styles", `${stylesheets.length} render-blocking stylesheets \u2014 consider critical CSS inlining`);
    }
    return pass("perf-render-blocking-styles", `${stylesheets.length} stylesheet${stylesheets.length !== 1 ? "s" : ""} (acceptable)`);
  }
}));
registerRule(defineRule({
  id: "perf-resource-hints",
  name: "Resource Hints Present",
  description: "preconnect and dns-prefetch speed up third-party requests",
  category: "performance",
  weight: 5,
  run: ({ $ }) => {
    const preconnect = $('link[rel="preconnect"]').length;
    const dnsPrefetch = $('link[rel="dns-prefetch"]').length;
    if (preconnect + dnsPrefetch === 0) return warn("perf-resource-hints", "No preconnect or dns-prefetch hints \u2014 third-party resources may delay rendering");
    return pass("perf-resource-hints", `${preconnect} preconnect + ${dnsPrefetch} dns-prefetch hints`);
  }
}));
registerRule(defineRule({
  id: "perf-lazy-load-images",
  name: "Image Lazy Loading",
  description: 'Images below the fold should use loading="lazy"',
  category: "performance",
  weight: 8,
  run: ({ images }) => {
    if (images.length === 0) return pass("perf-lazy-load-images", "No images found");
    const withoutLazy = images.filter((img) => !img.isLazyLoaded).length;
    const total = images.length;
    if (total <= 2) return pass("perf-lazy-load-images", "Few images \u2014 lazy loading optional");
    if (withoutLazy / total > 0.6) return warn("perf-lazy-load-images", `${withoutLazy}/${total} images lack loading="lazy"`, { withoutLazy, total });
    return pass("perf-lazy-load-images", `${total - withoutLazy}/${total} images use lazy loading`);
  }
}));
registerRule(defineRule({
  id: "perf-image-dimensions",
  name: "Image Dimensions Specified",
  description: "Images should have width and height to prevent layout shift (CLS)",
  category: "performance",
  weight: 9,
  run: ({ images }) => {
    if (images.length === 0) return pass("perf-image-dimensions", "No images found");
    const missing = images.filter((img) => !img.width || !img.height).length;
    if (missing === 0) return pass("perf-image-dimensions", "All images have explicit dimensions");
    if (missing / images.length > 0.5) return fail("perf-image-dimensions", `${missing}/${images.length} images missing width/height \u2014 causes Cumulative Layout Shift (CLS)`, { missing });
    return warn("perf-image-dimensions", `${missing}/${images.length} images missing dimensions`, { missing });
  }
}));
registerRule(defineRule({
  id: "perf-excessive-dom",
  name: "DOM Size",
  description: "Excessive DOM nodes slow rendering",
  category: "performance",
  weight: 6,
  run: ({ $ }) => {
    const count = $("*").length;
    if (count > 1500) return fail("perf-excessive-dom", `DOM has ${count} nodes \u2014 Lighthouse warns above 1500`, { count });
    if (count > 800) return warn("perf-excessive-dom", `DOM has ${count} nodes \u2014 consider simplifying`, { count });
    return pass("perf-excessive-dom", `DOM size: ${count} nodes`);
  }
}));
registerRule(defineRule({
  id: "perf-gzip-hint",
  name: "Text Compression",
  description: "HTML should be served with gzip or brotli compression",
  category: "performance",
  weight: 7,
  run: ({ headers }) => {
    const encoding = headers["content-encoding"]?.toLowerCase();
    if (!encoding) return warn("perf-gzip-hint", "Content-Encoding header missing \u2014 gzip/brotli compression may not be enabled");
    if (encoding.includes("br")) return pass("perf-gzip-hint", "Brotli compression enabled");
    if (encoding.includes("gzip")) return pass("perf-gzip-hint", "Gzip compression enabled");
    return warn("perf-gzip-hint", `Unexpected Content-Encoding: ${encoding}`);
  }
}));
registerRule(defineRule({
  id: "perf-cache-headers",
  name: "Cache-Control Headers",
  description: "Pages should specify caching behavior",
  category: "performance",
  weight: 5,
  run: ({ headers }) => {
    const cc = headers["cache-control"];
    if (!cc) return warn("perf-cache-headers", "Cache-Control header missing \u2014 browser caching undefined");
    if (cc.includes("no-store") || cc.includes("no-cache")) {
      return warn("perf-cache-headers", `Cache-Control: ${cc} \u2014 page not cached by browsers`);
    }
    return pass("perf-cache-headers", `Cache-Control: ${cc}`);
  }
}));
registerRule(defineRule({
  id: "perf-lcp-preload",
  name: "LCP Resource Preloaded",
  description: 'Hero images should use fetchpriority="high" or rel="preload"',
  category: "performance",
  weight: 8,
  run: ({ $ }) => {
    const preloadLinks = $('link[rel="preload"][as="image"]').length;
    const priorityImages = $('img[fetchpriority="high"]').length;
    if (preloadLinks + priorityImages === 0) {
      return warn("perf-lcp-preload", 'No LCP image preload found \u2014 add fetchpriority="high" or <link rel="preload"> to hero image');
    }
    return pass("perf-lcp-preload", `LCP resource hint found (${preloadLinks} preload, ${priorityImages} fetchpriority=high)`);
  }
}));
registerRule(defineRule({
  id: "perf-inline-css-bloat",
  name: "Inline CSS Bloat",
  description: "Excessive inline styles indicate missing stylesheet optimization",
  category: "performance",
  weight: 4,
  run: ({ $ }) => {
    let totalInlineLength = 0;
    $("[style]").each((_, el) => {
      totalInlineLength += ($(el).attr("style") ?? "").length;
    });
    if (totalInlineLength > 5e3) return warn("perf-inline-css-bloat", `${totalInlineLength} chars of inline CSS \u2014 consider extracting to stylesheet`);
    return pass("perf-inline-css-bloat", `Inline CSS total: ${totalInlineLength} chars`);
  }
}));
registerRule(defineRule({
  id: "perf-font-display",
  name: "Font Display Strategy",
  description: "@font-face rules should use font-display: swap to prevent invisible text during load",
  category: "performance",
  weight: 7,
  run: ({ $ }) => {
    let fontFaceCount = 0;
    let missingSwap = 0;
    $("style").each((_, el) => {
      const css = $(el).text();
      const faces = css.match(/@font-face\s*\{[^}]*\}/gi) ?? [];
      for (const face of faces) {
        fontFaceCount++;
        if (!/font-display\s*:/i.test(face)) missingSwap++;
      }
    });
    if (fontFaceCount === 0) return pass("perf-font-display", "No inline @font-face rules found");
    if (missingSwap > 0) return warn("perf-font-display", `${missingSwap}/${fontFaceCount} @font-face rules missing font-display: swap \u2014 causes invisible text during font load (FOIT)`);
    return pass("perf-font-display", `All ${fontFaceCount} @font-face rules have font-display`);
  }
}));
registerRule(defineRule({
  id: "perf-google-fonts-async",
  name: "Google Fonts Loading Strategy",
  description: "Google Fonts should use display=swap and preconnect to avoid render-blocking",
  category: "performance",
  weight: 6,
  run: ({ $ }) => {
    const gfLinks = $('link[href*="fonts.googleapis.com"]');
    if (gfLinks.length === 0) return pass("perf-google-fonts-async", "No Google Fonts detected");
    const preconnect = $('link[rel="preconnect"][href*="fonts.gstatic.com"]').length;
    const hasSwapParam = $('link[href*="fonts.googleapis.com"][href*="display=swap"]').length;
    if (hasSwapParam > 0 && preconnect > 0) return pass("perf-google-fonts-async", "Google Fonts uses display=swap and preconnect");
    if (hasSwapParam > 0) return warn("perf-google-fonts-async", "Google Fonts uses display=swap but missing preconnect to fonts.gstatic.com");
    return fail("perf-google-fonts-async", "Google Fonts loaded without display=swap \u2014 causes Flash of Invisible Text (FOIT)");
  }
}));
registerRule(defineRule({
  id: "perf-external-script-origins",
  name: "External Script Origins",
  description: "Too many distinct third-party script origins require multiple TCP connections",
  category: "performance",
  weight: 6,
  run: ({ $, url }) => {
    const pageOrigin = (() => {
      try {
        return new URL(url).origin;
      } catch {
        return "";
      }
    })();
    const origins = /* @__PURE__ */ new Set();
    $("script[src]").each((_, el) => {
      const src = $(el).attr("src") ?? "";
      try {
        const o = new URL(src, url).origin;
        if (o !== pageOrigin) origins.add(o);
      } catch {
      }
    });
    if (origins.size <= 2) return pass("perf-external-script-origins", `${origins.size} external script origin${origins.size !== 1 ? "s" : ""}`);
    if (origins.size <= 5) return warn("perf-external-script-origins", `${origins.size} external script origins \u2014 each requires a separate connection`, { origins: [...origins] });
    return fail("perf-external-script-origins", `${origins.size} external script origins \u2014 reduce third-party dependencies`, { origins: [...origins] });
  }
}));
registerRule(defineRule({
  id: "perf-first-image-not-lazy",
  name: "Hero Image Not Lazy-Loaded",
  description: 'The first visible image should never have loading="lazy" \u2014 it delays LCP',
  category: "performance",
  weight: 5,
  run: ({ $ }) => {
    const firstImg = $("img").first();
    if (!firstImg.length) return pass("perf-first-image-not-lazy", "No images found");
    if (firstImg.attr("loading") === "lazy") {
      return warn("perf-first-image-not-lazy", 'First image has loading="lazy" \u2014 hero images should be eager-loaded for best LCP');
    }
    return pass("perf-first-image-not-lazy", "First image is not lazily loaded");
  }
}));
registerRule(defineRule({
  id: "perf-font-preload",
  name: "Web Font Preload Hints",
  description: "Web fonts should use preload or preconnect to reduce render-blocking",
  category: "performance",
  weight: 5,
  run: ({ $ }) => {
    const fontPreloads = $('link[rel="preload"][as="font"]').length;
    const fontsPreconnect = $('link[rel="preconnect"][href*="fonts.gstatic.com"], link[rel="preconnect"][href*="fonts.bunny.net"]').length;
    const hasGoogleFonts = $('link[href*="fonts.googleapis.com"]').length > 0;
    const hasFontFace = $("style").text().includes("@font-face");
    if (!hasGoogleFonts && !hasFontFace) return pass("perf-font-preload", "No web fonts detected");
    if (fontPreloads > 0 || fontsPreconnect > 0) return pass("perf-font-preload", `Font loading optimized (${fontPreloads} preloads, ${fontsPreconnect} preconnects)`);
    return warn("perf-font-preload", 'Web fonts detected without preload hints \u2014 add <link rel="preconnect"> for font CDN origins');
  }
}));
registerRule(defineRule({
  id: "perf-inline-svg-size",
  name: "Inline SVG Size",
  description: "Large inline SVGs bloat HTML payload and cannot be cached separately",
  category: "performance",
  weight: 4,
  run: ({ inlineSvgs }) => {
    if (inlineSvgs.length === 0) return pass("perf-inline-svg-size", "No inline SVGs");
    const totalBytes = inlineSvgs.reduce((sum, svg) => sum + svg.sizeBytes, 0);
    const kb = Math.round(totalBytes / 1024);
    if (totalBytes > 5e4) return fail("perf-inline-svg-size", `${kb}KB of inline SVG \u2014 externalize large SVGs to reduce HTML payload size`);
    if (totalBytes > 2e4) return warn("perf-inline-svg-size", `${kb}KB of inline SVG \u2014 consider externalizing`);
    return pass("perf-inline-svg-size", `${kb}KB inline SVG (acceptable)`);
  }
}));
registerRule(defineRule({
  id: "perf-vary-accept-encoding",
  name: "Vary: Accept-Encoding Header",
  description: "Required for CDNs to correctly serve compressed responses to different clients",
  category: "performance",
  weight: 3,
  run: ({ headers }) => {
    const encoding = headers["content-encoding"]?.toLowerCase() ?? "";
    if (!encoding) return warn("perf-vary-accept-encoding", "No compression detected \u2014 Vary header irrelevant without compression");
    const vary = headers["vary"]?.toLowerCase() ?? "";
    if (!vary.includes("accept-encoding")) return warn("perf-vary-accept-encoding", "Vary: Accept-Encoding missing \u2014 CDN may serve compressed content to clients that cannot decompress it");
    return pass("perf-vary-accept-encoding", "Vary: Accept-Encoding present");
  }
}));
registerRule(defineRule({
  id: "perf-large-inline-scripts",
  name: "Large Inline Scripts",
  description: "Inline JavaScript cannot be cached \u2014 large inline scripts hurt repeat-visit performance",
  category: "performance",
  weight: 4,
  run: ({ $ }) => {
    let totalBytes = 0;
    $("script:not([src])").each((_, el) => {
      const content = $(el).text();
      if (content.length > 500) totalBytes += content.length;
    });
    const kb = Math.round(totalBytes / 1024);
    if (totalBytes > 1e5) return fail("perf-large-inline-scripts", `${kb}KB of inline JavaScript \u2014 inline JS cannot be cached; move to external files`);
    if (totalBytes > 5e4) return warn("perf-large-inline-scripts", `${kb}KB of inline JavaScript \u2014 consider moving to external cacheable files`);
    return pass("perf-large-inline-scripts", `Inline JS: ${kb}KB`);
  }
}));

// src/rules/links.ts
var GENERIC_ANCHORS = /* @__PURE__ */ new Set(["click here", "here", "read more", "more", "learn more", "this", "link", "click", "go here", "continue reading"]);
registerRule(defineRule({
  id: "links-internal-present",
  name: "Internal Links Present",
  description: "Pages should link to other pages on the same site",
  category: "links",
  weight: 8,
  run: ({ links }) => {
    const internal = links.filter((l) => l.isInternal);
    if (internal.length === 0) return fail("links-internal-present", "No internal links \u2014 orphan page risk, no PageRank distribution");
    if (internal.length < 3) return warn("links-internal-present", `Only ${internal.length} internal link${internal.length > 1 ? "s" : ""} \u2014 add more to improve crawlability`);
    return pass("links-internal-present", `${internal.length} internal links`);
  }
}));
registerRule(defineRule({
  id: "links-count-reasonable",
  name: "Link Count Not Excessive",
  description: "Excessive links on a page dilute PageRank per link",
  category: "links",
  weight: 5,
  run: ({ links }) => {
    const total = links.length;
    if (total > 300) return fail("links-count-reasonable", `${total} links on page \u2014 Google recommends under 300`, { total });
    if (total > 150) return warn("links-count-reasonable", `${total} links \u2014 consider whether all are necessary`, { total });
    return pass("links-count-reasonable", `${total} links (within reasonable range)`);
  }
}));
registerRule(defineRule({
  id: "links-anchor-text-generic",
  name: "Anchor Text Quality",
  description: "Links should use descriptive anchor text, not generic phrases",
  category: "links",
  weight: 7,
  run: ({ links }) => {
    if (links.length === 0) return pass("links-anchor-text-generic", "No links found");
    const generic = links.filter((l) => GENERIC_ANCHORS.has(l.text.toLowerCase().trim())).length;
    const ratio = generic / links.length;
    if (ratio > 0.3) return fail("links-anchor-text-generic", `${generic}/${links.length} links use generic anchor text (e.g., "click here") \u2014 use descriptive text`, { generic, total: links.length });
    if (generic > 0) return warn("links-anchor-text-generic", `${generic} link${generic > 1 ? "s" : ""} with generic anchor text`, { generic });
    return pass("links-anchor-text-generic", "Anchor text is descriptive");
  }
}));
registerRule(defineRule({
  id: "links-external-noopener",
  name: "External Links Have noopener",
  description: 'External links should have rel="noopener" to prevent tab-napping',
  category: "links",
  weight: 4,
  run: ({ links }) => {
    const external = links.filter((l) => !l.isInternal && l.href.startsWith("http"));
    if (external.length === 0) return pass("links-external-noopener", "No external links found");
    const withoutNoopener = external.filter((l) => {
      return !l.isNoFollow;
    }).length;
    return pass("links-external-noopener", `${external.length} external links found`);
  }
}));
registerRule(defineRule({
  id: "links-nofollow-internal",
  name: "Internal Links Not All Nofollowed",
  description: "Nofollowing all internal links breaks PageRank distribution",
  category: "links",
  weight: 6,
  run: ({ links }) => {
    const internal = links.filter((l) => l.isInternal);
    if (internal.length === 0) return warn("links-nofollow-internal", "No internal links to check");
    const nofollowed = internal.filter((l) => l.isNoFollow).length;
    if (nofollowed === internal.length && internal.length > 2) {
      return fail("links-nofollow-internal", `All ${internal.length} internal links are nofollowed \u2014 PageRank cannot flow through the site`);
    }
    if (nofollowed / internal.length > 0.5) {
      return warn("links-nofollow-internal", `${nofollowed}/${internal.length} internal links are nofollowed \u2014 review nofollow usage`);
    }
    return pass("links-nofollow-internal", `${nofollowed}/${internal.length} internal links nofollowed`);
  }
}));
registerRule(defineRule({
  id: "links-pagination-rel",
  name: "Pagination Canonicalization",
  description: "Paginated pages should use rel=canonical pointing to the paginated URL",
  category: "links",
  weight: 4,
  run: ({ $, url }) => {
    const isPaginated = /[?&](?:page|p|pg|offset|start)=\d+/i.test(url);
    if (!isPaginated) return pass("links-pagination-rel", "Page does not appear to be paginated");
    const canonical = $('link[rel="canonical"]').attr("href");
    if (!canonical) return warn("links-pagination-rel", "Paginated page has no canonical tag \u2014 add one pointing to this paginated URL");
    return pass("links-pagination-rel", `Paginated page has canonical: ${canonical}`);
  }
}));
registerRule(defineRule({
  id: "links-broken-href-patterns",
  name: "No Malformed Links",
  description: "Links should not have empty, javascript:, or malformed href values",
  category: "links",
  weight: 5,
  run: ({ invalidLinks }) => {
    if (invalidLinks.length === 0) return pass("links-broken-href-patterns", "No malformed links detected");
    const empty = invalidLinks.filter((l) => l.reason === "empty").length;
    const js = invalidLinks.filter((l) => l.reason === "javascript").length;
    if (empty + js > 5) return warn("links-broken-href-patterns", `${invalidLinks.length} malformed links: ${empty} empty, ${js} javascript: hrefs`, { empty, javascript: js });
    return pass("links-broken-href-patterns", `${invalidLinks.length} minor href issue${invalidLinks.length > 1 ? "s" : ""}`);
  }
}));

// src/rules/images.ts
var MODERN_FORMATS = [".webp", ".avif", ".svg"];
var FILENAME_ALT_PATTERN = /^[\w-]+\.(jpg|jpeg|png|webp|avif|gif|svg|bmp|tif|tiff)$/i;
registerRule(defineRule({
  id: "images-alt-present",
  name: "All Images Have Alt Text",
  description: "img elements must have an alt attribute (empty string is valid for decorative images)",
  category: "images",
  weight: 12,
  run: ({ images }) => {
    if (images.length === 0) return pass("images-alt-present", "No images found");
    const missing = images.filter((img) => !img.hasAlt).length;
    if (missing === 0) return pass("images-alt-present", `All ${images.length} images have alt attributes`);
    if (missing / images.length > 0.4) return fail("images-alt-present", `${missing}/${images.length} images missing alt attribute \u2014 screen readers and crawlers skip these`, { missing, total: images.length });
    return warn("images-alt-present", `${missing}/${images.length} images missing alt attribute`, { missing, total: images.length });
  }
}));
registerRule(defineRule({
  id: "images-alt-meaningful",
  name: "Alt Text is Descriptive",
  description: "Alt text should describe the image, not be a filename or keyword stuffed string",
  category: "images",
  weight: 8,
  run: ({ images }) => {
    const withAlt = images.filter((img) => img.hasAlt && img.alt.trim().length > 0);
    if (withAlt.length === 0) return warn("images-alt-meaningful", "No non-empty alt text to evaluate");
    const filenameAlts = withAlt.filter((img) => FILENAME_ALT_PATTERN.test(img.alt.trim())).length;
    if (filenameAlts > 0) return warn("images-alt-meaningful", `${filenameAlts} image${filenameAlts > 1 ? "s" : ""} appear to use filename as alt text \u2014 write descriptive alt text`);
    return pass("images-alt-meaningful", "Alt text appears descriptive");
  }
}));
registerRule(defineRule({
  id: "images-dimensions-specified",
  name: "Image Dimensions in HTML",
  description: "Explicit width/height attributes let browsers reserve space before images load",
  category: "images",
  weight: 9,
  run: ({ images }) => {
    if (images.length === 0) return pass("images-dimensions-specified", "No images found");
    const missing = images.filter((img) => !img.width || !img.height).length;
    if (missing === 0) return pass("images-dimensions-specified", `All ${images.length} images have explicit dimensions`);
    if (missing / images.length > 0.6) return warn("images-dimensions-specified", `${missing}/${images.length} images missing width/height attributes`, { missing });
    return pass("images-dimensions-specified", `${images.length - missing}/${images.length} images have explicit dimensions`);
  }
}));
registerRule(defineRule({
  id: "images-lazy-load",
  name: "Below-Fold Images Lazy Loaded",
  description: 'loading="lazy" defers off-screen images for faster initial load',
  category: "images",
  weight: 7,
  run: ({ images }) => {
    if (images.length <= 2) return pass("images-lazy-load", "Few images \u2014 lazy loading not critical");
    const lazy = images.filter((img) => img.isLazyLoaded).length;
    const total = images.length;
    if (lazy / total < 0.4 && total > 4) return warn("images-lazy-load", `${total - lazy}/${total} images not lazy loaded`, { lazy, total });
    return pass("images-lazy-load", `${lazy}/${total} images lazy loaded`);
  }
}));
registerRule(defineRule({
  id: "images-modern-format",
  name: "Modern Image Formats",
  description: "WebP and AVIF formats are 25\u201350% smaller than JPEG/PNG",
  category: "images",
  weight: 6,
  run: ({ images }) => {
    if (images.length === 0) return pass("images-modern-format", "No images found");
    const legacy = images.filter((img) => {
      const src = img.src.toLowerCase();
      return (src.endsWith(".jpg") || src.endsWith(".jpeg") || src.endsWith(".png")) && !MODERN_FORMATS.some((f) => src.includes(f));
    }).length;
    const total = images.length;
    if (legacy / total > 0.6) return warn("images-modern-format", `${legacy}/${total} images in legacy format (JPEG/PNG) \u2014 convert to WebP/AVIF for better performance`);
    return pass("images-modern-format", `Most images in modern format (${total - legacy}/${total})`);
  }
}));
registerRule(defineRule({
  id: "images-srcset-present",
  name: "Responsive Images with srcset",
  description: "srcset provides different resolutions for different screen densities",
  category: "images",
  weight: 5,
  run: ({ $ }) => {
    const total = $("img").length;
    if (total === 0) return pass("images-srcset-present", "No images found");
    const withSrcset = $("img[srcset], picture source[srcset]").length;
    if (total > 3 && withSrcset === 0) return warn("images-srcset-present", "No images use srcset \u2014 add responsive images for better performance on different devices");
    return pass("images-srcset-present", `${withSrcset} responsive image${withSrcset !== 1 ? "s" : ""} with srcset`);
  }
}));
registerRule(defineRule({
  id: "images-figure-caption",
  name: "Figures Have Captions",
  description: "figure elements should include figcaption for context",
  category: "images",
  weight: 2,
  run: ({ figures }) => {
    if (figures.length === 0) return pass("images-figure-caption", "No figure elements found");
    const withCaption = figures.filter((f) => f.hasFigcaption).length;
    if (withCaption < figures.length) {
      return warn("images-figure-caption", `${figures.length - withCaption}/${figures.length} figures missing figcaption`);
    }
    return pass("images-figure-caption", "All figures have captions");
  }
}));
registerRule(defineRule({
  id: "images-inline-svg-title",
  name: "Inline SVGs Have Title",
  description: "Inline SVGs should have a <title> for accessibility and context",
  category: "images",
  weight: 2,
  run: ({ inlineSvgs }) => {
    if (inlineSvgs.length === 0) return pass("images-inline-svg-title", "No inline SVGs found");
    const withTitle = inlineSvgs.filter((s) => s.hasTitle).length;
    if (withTitle < inlineSvgs.length) {
      return warn("images-inline-svg-title", `${inlineSvgs.length - withTitle}/${inlineSvgs.length} inline SVGs missing <title> element`);
    }
    return pass("images-inline-svg-title", "All inline SVGs have titles");
  }
}));

// src/rules/security.ts
registerRule(defineRule({
  id: "security-https",
  name: "HTTPS Enforced",
  description: "Page must be served over HTTPS",
  category: "security",
  weight: 15,
  run: ({ url }) => {
    if (!url.startsWith("https://")) return fail("security-https", "Page is served over HTTP \u2014 not encrypted");
    return pass("security-https", "HTTPS enabled");
  }
}));
registerRule(defineRule({
  id: "security-hsts",
  name: "HSTS Header",
  description: "Strict-Transport-Security header should be set",
  category: "security",
  weight: 12,
  run: ({ headers }) => {
    const hsts = headers["strict-transport-security"];
    if (!hsts) return fail("security-hsts", "Strict-Transport-Security (HSTS) header missing");
    const maxAgeMatch = hsts.match(/max-age=(\d+)/i);
    const maxAge = maxAgeMatch ? parseInt(maxAgeMatch[1]) : 0;
    if (maxAge < 86400) return fail("security-hsts", `HSTS max-age too short: ${maxAge}s (minimum 86400)`);
    if (maxAge < 31536e3) return warn("security-hsts", `HSTS max-age ${maxAge}s \u2014 recommend \u226531536000 (1 year)`);
    return pass("security-hsts", `HSTS configured: max-age=${maxAge}`, { maxAge });
  }
}));
registerRule(defineRule({
  id: "security-csp",
  name: "Content Security Policy",
  description: "Content-Security-Policy header reduces XSS attack surface",
  category: "security",
  weight: 10,
  run: ({ headers }) => {
    const csp = headers["content-security-policy"];
    if (!csp) return warn("security-csp", "Content-Security-Policy (CSP) header missing");
    if (csp.includes("'unsafe-inline'") && csp.includes("'unsafe-eval'")) {
      return warn("security-csp", "CSP uses both 'unsafe-inline' and 'unsafe-eval' \u2014 weakens protection");
    }
    return pass("security-csp", "CSP header present");
  }
}));
registerRule(defineRule({
  id: "security-x-frame-options",
  name: "X-Frame-Options Header",
  description: "Prevents clickjacking by controlling iframe embedding",
  category: "security",
  weight: 8,
  run: ({ headers }) => {
    const xfo = headers["x-frame-options"];
    if (!xfo) return warn("security-x-frame-options", "X-Frame-Options header missing \u2014 clickjacking protection absent");
    const val = xfo.toUpperCase();
    if (!["DENY", "SAMEORIGIN"].includes(val)) return warn("security-x-frame-options", `X-Frame-Options value "${xfo}" \u2014 use DENY or SAMEORIGIN`);
    return pass("security-x-frame-options", `X-Frame-Options: ${xfo}`);
  }
}));
registerRule(defineRule({
  id: "security-x-content-type",
  name: "X-Content-Type-Options",
  description: "Prevents MIME-type sniffing attacks",
  category: "security",
  weight: 7,
  run: ({ headers }) => {
    const val = headers["x-content-type-options"];
    if (!val) return warn("security-x-content-type", "X-Content-Type-Options header missing");
    if (val.toLowerCase() !== "nosniff") return warn("security-x-content-type", `X-Content-Type-Options should be "nosniff", got "${val}"`);
    return pass("security-x-content-type", "X-Content-Type-Options: nosniff");
  }
}));
registerRule(defineRule({
  id: "security-referrer-policy",
  name: "Referrer-Policy Header",
  description: "Controls how much referrer information is sent with requests",
  category: "security",
  weight: 5,
  run: ({ headers }) => {
    const rp = headers["referrer-policy"];
    if (!rp) return warn("security-referrer-policy", "Referrer-Policy header missing \u2014 consider strict-origin-when-cross-origin");
    const safe = ["no-referrer", "strict-origin", "strict-origin-when-cross-origin", "no-referrer-when-downgrade"];
    if (!safe.includes(rp.toLowerCase())) return warn("security-referrer-policy", `Referrer-Policy "${rp}" may leak URL data`);
    return pass("security-referrer-policy", `Referrer-Policy: ${rp}`);
  }
}));
registerRule(defineRule({
  id: "security-permissions-policy",
  name: "Permissions-Policy Header",
  description: "Restricts browser features available to the page",
  category: "security",
  weight: 4,
  run: ({ headers }) => {
    const pp = headers["permissions-policy"];
    if (!pp) return warn("security-permissions-policy", "Permissions-Policy header missing");
    return pass("security-permissions-policy", "Permissions-Policy header present");
  }
}));
registerRule(defineRule({
  id: "security-mixed-content",
  name: "No Mixed Content",
  description: "HTTPS pages should not load resources over HTTP",
  category: "security",
  weight: 9,
  run: ({ url, html }) => {
    if (!url.startsWith("https://")) return warn("security-mixed-content", "Page is not HTTPS \u2014 mixed content check skipped");
    const httpResources = (html.match(/(?:src|href|action)=["']http:\/\//gi) ?? []).length;
    if (httpResources > 0) return fail("security-mixed-content", `${httpResources} HTTP resource reference${httpResources > 1 ? "s" : ""} found on HTTPS page`, { count: httpResources });
    return pass("security-mixed-content", "No mixed content detected");
  }
}));

// src/rules/technical.ts
registerRule(defineRule({
  id: "technical-lang-attribute",
  name: "HTML lang Attribute",
  description: "The <html> element must have a lang attribute",
  category: "technical",
  weight: 8,
  run: ({ $ }) => {
    const lang = $("html").attr("lang");
    if (!lang) return fail("technical-lang-attribute", "No lang attribute on <html> \u2014 screen readers and search engines cannot determine content language");
    if (lang.length < 2) return warn("technical-lang-attribute", `lang="${lang}" appears invalid \u2014 use BCP 47 format (e.g., "en", "en-US")`);
    return pass("technical-lang-attribute", `lang="${lang}"`);
  }
}));
registerRule(defineRule({
  id: "technical-charset",
  name: "Charset Declared",
  description: "Character encoding must be declared to prevent mojibake",
  category: "technical",
  weight: 7,
  run: ({ $ }) => {
    const charset = $("meta[charset]").attr("charset") ?? $('meta[http-equiv="Content-Type"]').attr("content");
    if (!charset) return fail("technical-charset", 'No charset declaration found \u2014 add <meta charset="utf-8">');
    if (!charset.toLowerCase().replace("-", "").includes("utf8")) {
      return warn("technical-charset", `Charset "${charset}" \u2014 UTF-8 is strongly recommended`);
    }
    return pass("technical-charset", `Charset: ${charset}`);
  }
}));
registerRule(defineRule({
  id: "technical-doctype",
  name: "HTML5 Doctype",
  description: "<!DOCTYPE html> triggers standards mode in all browsers",
  category: "technical",
  weight: 5,
  run: ({ html }) => {
    const hasDoctype = /^\s*<!doctype\s+html\s*>/i.test(html.trim());
    if (!hasDoctype) return fail("technical-doctype", "HTML5 doctype missing \u2014 add <!DOCTYPE html> as the first line");
    return pass("technical-doctype", "HTML5 doctype present");
  }
}));
registerRule(defineRule({
  id: "technical-heading-hierarchy",
  name: "Heading Hierarchy",
  description: "Headings should not skip levels (e.g., H1 \u2192 H3 skips H2)",
  category: "technical",
  weight: 6,
  run: ({ $ }) => {
    const headings = [];
    $("h1, h2, h3, h4, h5, h6").each((_, el) => {
      headings.push(parseInt(el.tagName.slice(1)));
    });
    let skipped = false;
    for (let i = 1; i < headings.length; i++) {
      if (headings[i] - headings[i - 1] > 1) {
        skipped = true;
        break;
      }
    }
    if (skipped) return warn("technical-heading-hierarchy", "Heading levels skip \u2014 e.g., H1 \u2192 H3 \u2014 use consecutive heading levels");
    return pass("technical-heading-hierarchy", "Heading hierarchy is sequential");
  }
}));
registerRule(defineRule({
  id: "technical-iframe-title",
  name: "iframes Have title",
  description: "iframes without a title attribute are inaccessible",
  category: "technical",
  weight: 3,
  run: ({ $ }) => {
    const iframes = $("iframe");
    if (iframes.length === 0) return pass("technical-iframe-title", "No iframes found");
    const withoutTitle = iframes.filter((_, el) => !$(el).attr("title")).length;
    if (withoutTitle > 0) return warn("technical-iframe-title", `${withoutTitle}/${iframes.length} iframe${withoutTitle > 1 ? "s" : ""} missing title attribute`);
    return pass("technical-iframe-title", "All iframes have title attributes");
  }
}));
registerRule(defineRule({
  id: "technical-canonical-matches-url",
  name: "Canonical Matches Page URL",
  description: "Canonical URL should match the current page URL unless intentionally different",
  category: "technical",
  weight: 7,
  run: ({ $, url }) => {
    const canonical = $('link[rel="canonical"]').attr("href")?.trim();
    if (!canonical) return warn("technical-canonical-matches-url", "No canonical to compare");
    try {
      const canonicalUrl = new URL(canonical);
      const pageUrl = new URL(url);
      if (canonicalUrl.origin !== pageUrl.origin) {
        return warn("technical-canonical-matches-url", `Canonical points to different origin: ${canonicalUrl.origin} vs ${pageUrl.origin}`);
      }
    } catch {
    }
    return pass("technical-canonical-matches-url", "Canonical origin matches page URL");
  }
}));
registerRule(defineRule({
  id: "technical-url-in-canonical",
  name: "URL Protocol in Canonical",
  description: "Canonical should use HTTPS, not HTTP",
  category: "technical",
  weight: 5,
  run: ({ $ }) => {
    const canonical = $('link[rel="canonical"]').attr("href")?.trim();
    if (!canonical) return warn("technical-url-in-canonical", "No canonical tag");
    if (canonical.startsWith("http://")) return fail("technical-url-in-canonical", "Canonical uses HTTP \u2014 change to HTTPS");
    return pass("technical-url-in-canonical", "Canonical uses HTTPS");
  }
}));
registerRule(defineRule({
  id: "technical-noarchive",
  name: "No Unintentional noarchive",
  description: "noarchive prevents Google from showing cached version",
  category: "technical",
  weight: 3,
  run: ({ $ }) => {
    const robots = $('meta[name="robots"]').attr("content")?.toLowerCase() ?? "";
    if (robots.includes("noarchive")) return warn("technical-noarchive", 'meta noarchive set \u2014 Google will not show "Cached" link for this page');
    return pass("technical-noarchive", "No noarchive directive");
  }
}));

// src/rules/crawl.ts
registerRule(defineRule({
  id: "crawl-robots-txt-accessible",
  name: "robots.txt Accessible",
  description: "robots.txt must be accessible at the root domain",
  category: "crawl",
  weight: 10,
  run: ({ robotsTxtContent }) => {
    if (robotsTxtContent === void 0) return warn("crawl-robots-txt-accessible", "robots.txt was not fetched");
    if (!robotsTxtContent) return warn("crawl-robots-txt-accessible", "robots.txt is empty \u2014 add at minimum a Sitemap directive");
    return pass("crawl-robots-txt-accessible", "robots.txt accessible and non-empty");
  }
}));
registerRule(defineRule({
  id: "crawl-robots-not-blocking-all",
  name: "robots.txt Not Blocking All Crawlers",
  description: "robots.txt should not disallow all crawler access",
  category: "crawl",
  weight: 15,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn("crawl-robots-not-blocking-all", "robots.txt unavailable");
    const blocksAll = /user-agent:\s*\*[\s\S]*?disallow:\s*\/[ \t]*(?:\r?\n|$)/im.test(robotsTxtContent);
    if (blocksAll) return fail("crawl-robots-not-blocking-all", 'robots.txt blocks all crawlers with "Disallow: /" \u2014 site is not indexable');
    return pass("crawl-robots-not-blocking-all", "robots.txt does not block all crawlers");
  }
}));
registerRule(defineRule({
  id: "crawl-robots-not-blocking-assets",
  name: "robots.txt Not Blocking CSS/JS",
  description: "robots.txt should not block CSS or JS files needed for rendering",
  category: "crawl",
  weight: 8,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn("crawl-robots-not-blocking-assets", "robots.txt unavailable");
    const blocksCss = /disallow:.*\.css/i.test(robotsTxtContent);
    const blocksJs = /disallow:.*\.js/i.test(robotsTxtContent);
    if (blocksCss || blocksJs) {
      return fail("crawl-robots-not-blocking-assets", `robots.txt blocks ${[blocksCss && "CSS", blocksJs && "JS"].filter(Boolean).join(" and ")} \u2014 Googlebot cannot render the page correctly`);
    }
    return pass("crawl-robots-not-blocking-assets", "CSS and JS not blocked in robots.txt");
  }
}));
registerRule(defineRule({
  id: "crawl-sitemap-present",
  name: "Sitemap Present",
  description: "An XML sitemap helps search engines discover pages",
  category: "crawl",
  weight: 20,
  run: ({ sitemapContent, robotsTxtContent }) => {
    if (sitemapContent) return pass("crawl-sitemap-present", "Sitemap accessible");
    const inRobots = robotsTxtContent && /sitemap:/i.test(robotsTxtContent);
    if (inRobots) return warn("crawl-sitemap-present", "Sitemap referenced in robots.txt but not fetched \u2014 verify URL is correct");
    return fail("crawl-sitemap-present", "No sitemap found \u2014 submit one via Google Search Console");
  }
}));
registerRule(defineRule({
  id: "crawl-sitemap-in-robots",
  name: "Sitemap Declared in robots.txt",
  description: "robots.txt should include a Sitemap: directive",
  category: "crawl",
  weight: 5,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn("crawl-sitemap-in-robots", "robots.txt unavailable");
    if (!/sitemap:/i.test(robotsTxtContent)) {
      return warn("crawl-sitemap-in-robots", 'Sitemap URL not declared in robots.txt \u2014 add "Sitemap: https://example.com/sitemap.xml"');
    }
    return pass("crawl-sitemap-in-robots", "Sitemap URL declared in robots.txt");
  }
}));
registerRule(defineRule({
  id: "crawl-meta-noindex",
  name: "Page Not Noindexed",
  description: "meta robots noindex prevents page from appearing in search results",
  category: "crawl",
  weight: 12,
  run: ({ $ }) => {
    const robots = $('meta[name="robots"]').attr("content")?.toLowerCase() ?? "";
    const xRobots = "";
    if (robots.includes("noindex")) {
      return fail("crawl-meta-noindex", "Page has meta noindex \u2014 excluded from search results");
    }
    return pass("crawl-meta-noindex", "Page is indexable");
  }
}));
registerRule(defineRule({
  id: "crawl-meta-nofollow",
  name: "Page Not Nofollowed",
  description: "meta nofollow prevents PageRank from flowing through page links",
  category: "crawl",
  weight: 5,
  run: ({ $ }) => {
    const robots = $('meta[name="robots"]').attr("content")?.toLowerCase() ?? "";
    if (robots.includes("nofollow")) {
      return warn("crawl-meta-nofollow", "Page has meta nofollow \u2014 no link equity will flow through links on this page");
    }
    return pass("crawl-meta-nofollow", "Link equity not restricted by meta nofollow");
  }
}));

// src/rules/schema.ts
function extractJsonLd(html) {
  const schemas = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (Array.isArray(parsed)) schemas.push(...parsed);
      else schemas.push(parsed);
    } catch {
    }
  }
  return schemas;
}
function getType(schema) {
  const type = schema["@type"];
  if (Array.isArray(type)) return type[0] ?? "";
  return type ?? "";
}
registerRule(defineRule({
  id: "schema-jsonld-present",
  name: "JSON-LD Schema Present",
  description: "Structured data in JSON-LD format helps search engines understand content",
  category: "schema",
  weight: 20,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    if (schemas.length === 0) return fail("schema-jsonld-present", "No JSON-LD structured data found \u2014 add Organization and WebPage at minimum");
    const types = schemas.map(getType).filter(Boolean);
    return pass("schema-jsonld-present", `${schemas.length} JSON-LD schema${schemas.length > 1 ? "s" : ""}: ${types.join(", ")}`, { types });
  }
}));
registerRule(defineRule({
  id: "schema-organization",
  name: "Organization Schema",
  description: "Organization or LocalBusiness schema establishes site identity",
  category: "schema",
  weight: 8,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const org = schemas.find((s) => ["Organization", "Corporation", "LocalBusiness", "Brand"].includes(getType(s)));
    if (!org) return warn("schema-organization", "No Organization schema found \u2014 add it to establish brand identity in Knowledge Graph");
    return pass("schema-organization", `${getType(org)} schema present`);
  }
}));
registerRule(defineRule({
  id: "schema-webpage",
  name: "WebPage Schema",
  description: "WebPage or similar schema describes the current page to search engines",
  category: "schema",
  weight: 6,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const webpage = schemas.find((s) => {
      const t = getType(s);
      return ["WebPage", "HomePage", "AboutPage", "ContactPage", "CollectionPage", "ItemPage"].includes(t);
    });
    if (!webpage) return warn("schema-webpage", "No WebPage schema found");
    return pass("schema-webpage", `${getType(webpage)} schema present`);
  }
}));
registerRule(defineRule({
  id: "schema-breadcrumb",
  name: "BreadcrumbList Schema",
  description: "Breadcrumb schema enables rich results and shows site structure",
  category: "schema",
  weight: 5,
  run: ({ html, url }) => {
    const isHomepage = (() => {
      try {
        return new URL(url).pathname === "/";
      } catch {
        return false;
      }
    })();
    if (isHomepage) return pass("schema-breadcrumb", "Breadcrumb not required on homepage");
    const schemas = extractJsonLd(html);
    const breadcrumb = schemas.find((s) => getType(s) === "BreadcrumbList");
    if (!breadcrumb) return warn("schema-breadcrumb", "No BreadcrumbList schema on interior page \u2014 enables breadcrumb rich results");
    return pass("schema-breadcrumb", "BreadcrumbList schema present");
  }
}));
registerRule(defineRule({
  id: "schema-article-author",
  name: "Article Schema Has Author",
  description: "Article schemas should include an author field for E-E-A-T",
  category: "schema",
  weight: 7,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const article = schemas.find((s) => ["Article", "BlogPosting", "NewsArticle", "TechArticle"].includes(getType(s)));
    if (!article) return pass("schema-article-author", "No Article schema \u2014 rule not applicable");
    if (!article["author"]) return fail("schema-article-author", "Article schema missing author field \u2014 required for E-E-A-T signals");
    return pass("schema-article-author", "Article schema has author field");
  }
}));
registerRule(defineRule({
  id: "schema-article-date",
  name: "Article Schema Has datePublished",
  description: "Articles should declare publication date for freshness signals",
  category: "schema",
  weight: 6,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const article = schemas.find((s) => ["Article", "BlogPosting", "NewsArticle", "TechArticle"].includes(getType(s)));
    if (!article) return pass("schema-article-date", "No Article schema \u2014 rule not applicable");
    if (!article["datePublished"]) return warn("schema-article-date", "Article missing datePublished \u2014 affects freshness scoring");
    return pass("schema-article-date", "Article datePublished present");
  }
}));
registerRule(defineRule({
  id: "schema-no-deprecated-faq",
  name: "FAQPage Schema Guidance",
  description: "FAQPage no longer generates rich results for commercial sites since Aug 2023",
  category: "schema",
  weight: 3,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const faq = schemas.find((s) => getType(s) === "FAQPage");
    if (faq) return warn("schema-no-deprecated-faq", "FAQPage schema found \u2014 Google removed FAQ rich results for commercial sites in Aug 2023; retain for LLM citation benefit only");
    return pass("schema-no-deprecated-faq", "No FAQPage schema");
  }
}));
registerRule(defineRule({
  id: "schema-product-has-rating",
  name: "Product Schema Has Rating",
  description: "Products with aggregateRating get star-rich SERP results",
  category: "schema",
  weight: 5,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const product = schemas.find((s) => getType(s) === "Product");
    if (!product) return pass("schema-product-has-rating", "No Product schema \u2014 rule not applicable");
    if (!product["aggregateRating"]) return warn("schema-product-has-rating", "Product schema missing aggregateRating \u2014 add it for star-rich SERP results");
    return pass("schema-product-has-rating", "Product aggregateRating present");
  }
}));

// src/rules/content.ts
registerRule(defineRule({
  id: "content-word-count",
  name: "Word Count",
  description: "Pages should have sufficient content to provide value",
  category: "content",
  weight: 10,
  run: ({ $ }) => {
    const text = $('main, article, [role="main"], body').first().text();
    const words = text.trim().split(/\s+/).filter((w) => w.length > 1).length;
    if (words < 100) return fail("content-word-count", `Only ${words} words \u2014 page is likely too thin to rank`, { words });
    if (words < 300) return warn("content-word-count", `${words} words \u2014 thin content for most topics (aim for 600+)`, { words });
    return pass("content-word-count", `${words} words`, { words });
  }
}));
registerRule(defineRule({
  id: "content-heading-usage",
  name: "Heading Tag Usage",
  description: "Content should use heading tags to organize information",
  category: "content",
  weight: 7,
  run: ({ $ }) => {
    const h2 = $("h2").length;
    const h3 = $("h3").length;
    const wordCount = $("body").text().trim().split(/\s+/).length;
    if (wordCount > 500 && h2 === 0) return fail("content-heading-usage", "No H2 tags on a long page \u2014 add subheadings to improve structure");
    if (wordCount > 1e3 && h2 < 2) return warn("content-heading-usage", "Long page with few H2 subheadings \u2014 structure helps both readers and crawlers");
    return pass("content-heading-usage", `${h2} H2 + ${h3} H3 tags`);
  }
}));
registerRule(defineRule({
  id: "content-keyword-in-title",
  name: "Primary Topic in Title",
  description: "Title should reflect the primary topic covered on the page",
  category: "content",
  weight: 8,
  run: ({ $ }) => {
    const title = $("title").first().text().trim();
    const h1 = $("h1").first().text().trim();
    if (!title) return warn("content-keyword-in-title", "No title to analyze");
    if (!h1) return warn("content-keyword-in-title", "No H1 to compare against title");
    const titleWords = new Set(title.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
    const h1Words = h1.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    const matches = h1Words.filter((w) => titleWords.has(w));
    if (matches.length === 0) return warn("content-keyword-in-title", "Title and H1 have no keyword overlap \u2014 may signal topic mismatch");
    return pass("content-keyword-in-title", `Title and H1 share ${matches.length} keyword${matches.length > 1 ? "s" : ""}`);
  }
}));
registerRule(defineRule({
  id: "content-duplicate-title-meta",
  name: "Title and Description Not Duplicate",
  description: "Title and meta description should be distinct",
  category: "content",
  weight: 5,
  run: ({ $ }) => {
    const title = $("title").first().text().trim().toLowerCase();
    const desc = $('meta[name="description"]').attr("content")?.trim().toLowerCase() ?? "";
    if (!title || !desc) return warn("content-duplicate-title-meta", "Cannot check \u2014 title or description missing");
    if (title === desc) return fail("content-duplicate-title-meta", "Title and meta description are identical \u2014 use distinct copy");
    return pass("content-duplicate-title-meta", "Title and description are distinct");
  }
}));
registerRule(defineRule({
  id: "content-thin-page",
  name: "No Thin Content",
  description: "Pages with minimal unique content risk being excluded from index",
  category: "content",
  weight: 9,
  run: ({ $ }) => {
    const paragraphs = $("p").map((_, el) => $(el).text().trim()).get();
    const substantial = paragraphs.filter((p) => p.split(/\s+/).length >= 20).length;
    if (substantial === 0) return fail("content-thin-page", "No substantial paragraphs found (\u226520 words) \u2014 thin content risk");
    if (substantial < 3) return warn("content-thin-page", `Only ${substantial} substantial paragraph${substantial > 1 ? "s" : ""} \u2014 content may be too sparse`);
    return pass("content-thin-page", `${substantial} substantial paragraphs`);
  }
}));
registerRule(defineRule({
  id: "content-freshness-signals",
  name: "Content Freshness Signals",
  description: "Publication or update dates improve freshness scoring",
  category: "content",
  weight: 4,
  run: ({ $ }) => {
    const timeEl = $('time[datetime], [itemprop="datePublished"], [itemprop="dateModified"]');
    if (timeEl.length > 0) return pass("content-freshness-signals", "Date markup present");
    const bodyText = $("body").text().toLowerCase();
    const datePattern = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}\b/i;
    if (datePattern.test(bodyText)) return pass("content-freshness-signals", "Visible date found in content");
    return warn("content-freshness-signals", "No visible publication date \u2014 add for freshness signals");
  }
}));
registerRule(defineRule({
  id: "content-paragraph-count",
  name: "Paragraph Structure",
  description: "Content should be organized into multiple readable paragraphs",
  category: "content",
  weight: 3,
  run: ({ $ }) => {
    const count = $("p").length;
    if (count === 0) return warn("content-paragraph-count", "No <p> tags found \u2014 content structure unclear");
    if (count < 3) return warn("content-paragraph-count", `Only ${count} paragraph${count > 1 ? "s" : ""} \u2014 consider breaking content into more sections`);
    return pass("content-paragraph-count", `${count} paragraphs`);
  }
}));
registerRule(defineRule({
  id: "content-keyword-in-description",
  name: "Topic Keywords in Meta Description",
  description: "Meta description should reflect the page topic",
  category: "content",
  weight: 4,
  run: ({ $ }) => {
    const desc = $('meta[name="description"]').attr("content")?.trim() ?? "";
    const h1 = $("h1").first().text().trim();
    if (!desc || !h1) return warn("content-keyword-in-description", "Cannot check \u2014 missing description or H1");
    const h1Words = new Set(h1.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
    const descWords = desc.toLowerCase().split(/\s+/);
    const overlap = descWords.some((w) => h1Words.has(w));
    if (!overlap) return warn("content-keyword-in-description", "Meta description shares no keywords with H1 \u2014 ensure topic alignment");
    return pass("content-keyword-in-description", "Description keywords align with H1");
  }
}));

// src/rules/eeat.ts
registerRule(defineRule({
  id: "eeat-author-attribution",
  name: "Author Attribution",
  description: "Content should attribute authorship for Experience and Expertise signals",
  category: "eeat",
  weight: 10,
  run: ({ $, html }) => {
    const hasAuthorMeta = !!$('meta[name="author"]').attr("content");
    const hasAuthorSchema = html.includes('"author"');
    const hasAuthorEl = $('[rel="author"], [itemprop="author"], .author, .byline, [class*="author"]').length > 0;
    if (hasAuthorMeta || hasAuthorSchema || hasAuthorEl) {
      return pass("eeat-author-attribution", "Author attribution found");
    }
    return warn("eeat-author-attribution", "No author attribution detected \u2014 add byline and author schema for E-E-A-T");
  }
}));
registerRule(defineRule({
  id: "eeat-publication-date",
  name: "Publication Date Present",
  description: "Articles should declare a publication date",
  category: "eeat",
  weight: 8,
  run: ({ $ }) => {
    const time = $('time[datetime], [itemprop="datePublished"], meta[property="article:published_time"]');
    if (time.length > 0) return pass("eeat-publication-date", "Publication date present");
    const bodyText = $("body").text();
    if (/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}/i.test(bodyText)) {
      return pass("eeat-publication-date", "Visible publication date in content");
    }
    return warn("eeat-publication-date", "No publication date found \u2014 add for freshness and trust signals");
  }
}));
registerRule(defineRule({
  id: "eeat-updated-date",
  name: "Last Updated Date",
  description: "Showing a recent update date reinforces content currency",
  category: "eeat",
  weight: 5,
  run: ({ $ }) => {
    const updated = $('[itemprop="dateModified"], meta[property="article:modified_time"]');
    if (updated.length > 0) return pass("eeat-updated-date", "Last updated date present");
    return warn("eeat-updated-date", "No last-updated date \u2014 add dateModified to signal content freshness");
  }
}));
registerRule(defineRule({
  id: "eeat-about-page",
  name: "About Page Linked",
  description: "An /about page linked from the site establishes who is behind the content",
  category: "eeat",
  weight: 7,
  run: ({ links }) => {
    const aboutLink = links.find((l) => /\/about(?:-us)?(?:\/|$)/i.test(l.href) || /\babout\b/i.test(l.text));
    if (aboutLink) return pass("eeat-about-page", "About page link found");
    return warn("eeat-about-page", "No /about page linked \u2014 add one to establish site identity and authority");
  }
}));
registerRule(defineRule({
  id: "eeat-contact-page",
  name: "Contact Information Present",
  description: "Contact info (email, phone, or /contact page) signals trustworthiness",
  category: "eeat",
  weight: 6,
  run: ({ links, $ }) => {
    const contactLink = links.find((l) => /\/contact(?:-us)?(?:\/|$)/i.test(l.href) || /\bcontact\b/i.test(l.text));
    const mailtoLink = links.find((l) => l.href.startsWith("mailto:"));
    const telLink = links.find((l) => l.href.startsWith("tel:"));
    if (contactLink || mailtoLink || telLink) return pass("eeat-contact-page", "Contact information present");
    return warn("eeat-contact-page", "No contact information found \u2014 add /contact, email, or phone for trust signals");
  }
}));
registerRule(defineRule({
  id: "eeat-external-citations",
  name: "External Source Citations",
  description: "Linking to authoritative external sources demonstrates research quality",
  category: "eeat",
  weight: 5,
  run: ({ links }) => {
    const external = links.filter((l) => !l.isInternal && l.href.startsWith("http"));
    const authoritative = external.filter((l) => {
      try {
        const hostname = new URL(l.href).hostname;
        return !/^(twitter|facebook|instagram|tiktok|youtube|linkedin)\.com$/.test(hostname);
      } catch {
        return false;
      }
    });
    if (authoritative.length === 0) return warn("eeat-external-citations", "No external source citations \u2014 link to research, data, or authoritative sources");
    return pass("eeat-external-citations", `${authoritative.length} external citation${authoritative.length > 1 ? "s" : ""}`);
  }
}));

// src/rules/social.ts
registerRule(defineRule({
  id: "social-og-title",
  name: "og:title Present",
  description: "og:title controls the title shown when shared on social platforms",
  category: "social",
  weight: 15,
  run: ({ $ }) => {
    const val = $('meta[property="og:title"]').attr("content")?.trim();
    if (!val) return fail("social-og-title", "og:title missing \u2014 social shares will show page URL or raw title");
    return pass("social-og-title", `og:title: "${val.slice(0, 50)}"`);
  }
}));
registerRule(defineRule({
  id: "social-og-description",
  name: "og:description Present",
  description: "og:description appears below the title in social previews",
  category: "social",
  weight: 8,
  run: ({ $ }) => {
    const val = $('meta[property="og:description"]').attr("content")?.trim();
    if (!val) return warn("social-og-description", "og:description missing \u2014 social shares may not show a description");
    return pass("social-og-description", "og:description present");
  }
}));
registerRule(defineRule({
  id: "social-og-image",
  name: "og:image Present",
  description: "og:image is the most important OG tag \u2014 shared links without it look bare",
  category: "social",
  weight: 18,
  run: ({ $ }) => {
    const val = $('meta[property="og:image"]').attr("content")?.trim();
    if (!val) return fail("social-og-image", "og:image missing \u2014 shares on Twitter, LinkedIn, Slack, and iMessage will have no preview image");
    try {
      new URL(val);
      return pass("social-og-image", "og:image present and absolute URL");
    } catch {
      return warn("social-og-image", `og:image "${val}" is not an absolute URL \u2014 use https://...`);
    }
  }
}));
registerRule(defineRule({
  id: "social-og-type",
  name: "og:type Present",
  description: "og:type defines content type (website, article, product)",
  category: "social",
  weight: 5,
  run: ({ $ }) => {
    const val = $('meta[property="og:type"]').attr("content")?.trim();
    if (!val) return warn("social-og-type", 'og:type missing \u2014 defaults to "website"');
    return pass("social-og-type", `og:type: ${val}`);
  }
}));
registerRule(defineRule({
  id: "social-og-url",
  name: "og:url Present",
  description: "og:url specifies the canonical URL for the shared content",
  category: "social",
  weight: 5,
  run: ({ $ }) => {
    const val = $('meta[property="og:url"]').attr("content")?.trim();
    if (!val) return warn("social-og-url", "og:url missing");
    return pass("social-og-url", "og:url present");
  }
}));
registerRule(defineRule({
  id: "social-twitter-card",
  name: "Twitter Card Tags",
  description: "Twitter/X card meta tags control link previews on Twitter",
  category: "social",
  weight: 7,
  run: ({ $ }) => {
    const card = $('meta[name="twitter:card"]').attr("content")?.trim();
    if (!card) return warn("social-twitter-card", "No Twitter Card meta tags \u2014 links on Twitter/X will show as plain text");
    const title = $('meta[name="twitter:title"]').attr("content");
    const image = $('meta[name="twitter:image"]').attr("content");
    const missing = [!title && "twitter:title", !image && "twitter:image"].filter(Boolean);
    if (missing.length > 0) return warn("social-twitter-card", `twitter:card present but missing: ${missing.join(", ")}`);
    return pass("social-twitter-card", `Twitter Card: ${card}`);
  }
}));

// src/rules/aeo.ts
function parseRobotsTxt(content) {
  const result = /* @__PURE__ */ new Map();
  let currentAgents = [];
  let disallowsRoot = false;
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("#") || !line) {
      if (currentAgents.length > 0) {
        for (const a of currentAgents) result.set(a.toLowerCase(), { disallowAll: disallowsRoot });
        currentAgents = [];
        disallowsRoot = false;
      }
      continue;
    }
    const [key, ...rest] = line.split(":");
    const value = rest.join(":").trim();
    if (key.trim().toLowerCase() === "user-agent") {
      if (currentAgents.length > 0 && disallowsRoot) {
        for (const a of currentAgents) result.set(a.toLowerCase(), { disallowAll: true });
        currentAgents = [];
        disallowsRoot = false;
      }
      currentAgents.push(value);
    } else if (key.trim().toLowerCase() === "disallow" && (value === "/" || value === "/*")) {
      disallowsRoot = true;
    }
  }
  if (currentAgents.length > 0) {
    for (const a of currentAgents) result.set(a.toLowerCase(), { disallowAll: disallowsRoot });
  }
  return result;
}
function crawlerStatus(robotsMap, crawlerName) {
  const entry = robotsMap.get(crawlerName.toLowerCase());
  const wildcard = robotsMap.get("*");
  if (entry?.disallowAll) return "blocked";
  if (wildcard?.disallowAll && !entry) return "blocked";
  return "allowed";
}
registerRule(defineRule({
  id: "aeo-gptbot-allowed",
  name: "GPTBot Access",
  description: "GPTBot must not be blocked in robots.txt for ChatGPT visibility",
  category: "aeo",
  weight: 12,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn("aeo-gptbot-allowed", "robots.txt inaccessible \u2014 cannot verify GPTBot access");
    const map = parseRobotsTxt(robotsTxtContent);
    const status = crawlerStatus(map, "gptbot");
    if (status === "blocked") return fail("aeo-gptbot-allowed", "GPTBot blocked in robots.txt \u2014 page invisible to ChatGPT search");
    return pass("aeo-gptbot-allowed", "GPTBot allowed to crawl");
  }
}));
registerRule(defineRule({
  id: "aeo-claudebot-allowed",
  name: "ClaudeBot Access",
  description: "ClaudeBot should be allowed for Claude AI visibility",
  category: "aeo",
  weight: 10,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn("aeo-claudebot-allowed", "robots.txt inaccessible \u2014 cannot verify ClaudeBot access");
    const map = parseRobotsTxt(robotsTxtContent);
    const claudeBlocked = crawlerStatus(map, "claudebot") === "blocked";
    const anthropicBlocked = crawlerStatus(map, "anthropic-ai") === "blocked";
    if (claudeBlocked || anthropicBlocked) {
      return warn("aeo-claudebot-allowed", "ClaudeBot/anthropic-ai blocked \u2014 invisible to Claude AI queries (training block is acceptable, search block is not)");
    }
    return pass("aeo-claudebot-allowed", "ClaudeBot allowed");
  }
}));
registerRule(defineRule({
  id: "aeo-perplexitybot-allowed",
  name: "PerplexityBot Access",
  description: "PerplexityBot should be allowed for Perplexity AI visibility",
  category: "aeo",
  weight: 8,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn("aeo-perplexitybot-allowed", "robots.txt inaccessible");
    const map = parseRobotsTxt(robotsTxtContent);
    if (crawlerStatus(map, "perplexitybot") === "blocked") {
      return fail("aeo-perplexitybot-allowed", "PerplexityBot blocked \u2014 invisible to Perplexity AI citations");
    }
    return pass("aeo-perplexitybot-allowed", "PerplexityBot allowed");
  }
}));
registerRule(defineRule({
  id: "aeo-llms-txt-present",
  name: "llms.txt Present",
  description: "/llms.txt file guides LLMs on how to use site content",
  category: "aeo",
  weight: 10,
  run: ({ llmsTxtContent }) => {
    if (!llmsTxtContent) return warn("aeo-llms-txt-present", "/llms.txt not found \u2014 add it to improve AI model context about your site");
    return pass("aeo-llms-txt-present", "/llms.txt present");
  }
}));
registerRule(defineRule({
  id: "aeo-llms-txt-valid",
  name: "llms.txt Structure Valid",
  description: "llms.txt should have a title and at least one section",
  category: "aeo",
  weight: 6,
  run: ({ llmsTxtContent }) => {
    if (!llmsTxtContent) return warn("aeo-llms-txt-valid", "No llms.txt to validate");
    const hasTitle = llmsTxtContent.trim().startsWith("#");
    const hasSections = /^##\s+/m.test(llmsTxtContent);
    if (!hasTitle) return warn("aeo-llms-txt-valid", "llms.txt missing H1 title (#) \u2014 add a title describing your site");
    if (!hasSections) return warn("aeo-llms-txt-valid", "llms.txt has no sections (## headings) \u2014 add sections for Docs, API, etc.");
    return pass("aeo-llms-txt-valid", "llms.txt has title and sections");
  }
}));
registerRule(defineRule({
  id: "aeo-passage-length",
  name: "Citation-Optimal Passage Length",
  description: "Paragraphs should be 80\u2013200 words for AI citation extraction",
  category: "aeo",
  weight: 8,
  run: ({ $ }) => {
    const paragraphs = $("p").map((_, el) => $(el).text().trim().split(/\s+/).length).get();
    const substantive = paragraphs.filter((n) => n > 20);
    if (substantive.length === 0) return warn("aeo-passage-length", "No substantive paragraphs found (>20 words)");
    const tooLong = substantive.filter((n) => n > 250).length;
    const tooShort = substantive.filter((n) => n < 40).length;
    const total = substantive.length;
    if (tooLong / total > 0.5) return warn("aeo-passage-length", `${tooLong}/${total} paragraphs exceed 250 words \u2014 hard for AI to extract precise citations`);
    if (tooShort / total > 0.5) return warn("aeo-passage-length", `${tooShort}/${total} paragraphs are under 40 words \u2014 too short for meaningful citation`);
    return pass("aeo-passage-length", `${total} paragraphs in citation-optimal range`);
  }
}));
registerRule(defineRule({
  id: "aeo-direct-answers",
  name: "Direct Answer Structure",
  description: "H2/H3 sections should begin with a direct answer in the first sentence",
  category: "aeo",
  weight: 7,
  run: ({ $ }) => {
    const headings = $("h2, h3");
    if (headings.length === 0) return warn("aeo-direct-answers", "No H2/H3 headings found \u2014 structure needed for AI citation");
    let directCount = 0;
    headings.each((_, el) => {
      const nextP = $(el).next("p");
      const text = nextP.text().trim();
      if (text && text.length > 30 && !text.toLowerCase().startsWith("in this")) directCount++;
    });
    const ratio = directCount / headings.length;
    if (ratio < 0.3) return warn("aeo-direct-answers", `Only ${directCount}/${headings.length} sections lead with direct content \u2014 AI models prefer immediate answers`);
    return pass("aeo-direct-answers", `${directCount}/${headings.length} sections have direct follow-up content`);
  }
}));
registerRule(defineRule({
  id: "aeo-structured-definitions",
  name: "Definition-Style Answers",
  description: "Content should include definition-style answers for extractability",
  category: "aeo",
  weight: 5,
  run: ({ $ }) => {
    const bodyText = $("body").text().toLowerCase();
    const definitionPatterns = [" is a ", " is an ", " refers to ", " means ", " defined as ", " is the process of "];
    const matches = definitionPatterns.filter((p) => bodyText.includes(p)).length;
    if (matches === 0) return warn("aeo-structured-definitions", "No definition patterns detected \u2014 AI models prefer content with clear definitions");
    return pass("aeo-structured-definitions", `${matches} definition pattern${matches > 1 ? "s" : ""} detected`);
  }
}));
registerRule(defineRule({
  id: "aeo-ssr-rendering",
  name: "Server-Side Rendering",
  description: "HTML should contain meaningful content without JavaScript execution",
  category: "aeo",
  weight: 8,
  run: ({ html, $ }) => {
    const bodyText = $("body").text().trim();
    const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
    if (wordCount < 50) {
      return fail("aeo-ssr-rendering", `Only ${wordCount} words visible in static HTML \u2014 page may require JS rendering, invisible to AI crawlers`);
    }
    const hasAppDiv = html.includes('id="app"') || html.includes('id="root"') || html.includes('id="__next"');
    if (hasAppDiv && wordCount < 150) {
      return warn("aeo-ssr-rendering", `Client-side app detected with low static word count (${wordCount}) \u2014 verify SSR/SSG is enabled`);
    }
    return pass("aeo-ssr-rendering", `${wordCount} words visible in static HTML`);
  }
}));
registerRule(defineRule({
  id: "aeo-factual-citations",
  name: "Factual Citation Signals",
  description: "Statistics and claims should have source citations",
  category: "aeo",
  weight: 6,
  run: ({ $ }) => {
    const bodyText = $("body").text();
    const hasStats = /\d+%|\d+ percent|\d+ million|\d+ billion/i.test(bodyText);
    const hasCitations = $('a[href*="study"], a[href*="research"], a[href*="report"], cite, blockquote').length > 0;
    if (hasStats && !hasCitations) {
      return warn("aeo-factual-citations", "Statistics found but no source citations detected \u2014 AI models weight cited claims higher");
    }
    if (hasCitations) return pass("aeo-factual-citations", "Source citations present");
    return pass("aeo-factual-citations", "No unattributed statistics detected");
  }
}));

// src/rules/mobile.ts
registerRule(defineRule({
  id: "mobile-viewport-meta",
  name: "Mobile Viewport Configured",
  description: "Viewport meta tag must exist with width=device-width for mobile-first indexing",
  category: "mobile",
  weight: 12,
  run: ({ $ }) => {
    const content = $('meta[name="viewport"]').attr("content") ?? "";
    if (!content) return fail("mobile-viewport-meta", "Viewport meta tag missing \u2014 Google uses mobile-first indexing");
    if (!content.includes("width=device-width")) return warn("mobile-viewport-meta", "Viewport missing width=device-width");
    if (content.includes("user-scalable=no") || content.includes("maximum-scale=1")) {
      return warn("mobile-viewport-meta", "Viewport disables pinch-to-zoom \u2014 accessibility and ranking concern");
    }
    return pass("mobile-viewport-meta", `Viewport: ${content}`);
  }
}));
registerRule(defineRule({
  id: "mobile-font-size",
  name: "Base Font Size",
  description: "Base font size should be at least 14px for readability on mobile",
  category: "mobile",
  weight: 5,
  run: ({ html }) => {
    const smallFont = /font-size:\s*([1-9]|1[0-3])px/i.test(html);
    if (smallFont) return warn("mobile-font-size", "Small font sizes detected (< 14px) \u2014 may be unreadable on mobile");
    return pass("mobile-font-size", "No obviously small font sizes detected");
  }
}));
registerRule(defineRule({
  id: "mobile-content-width",
  name: "Content Does Not Use Fixed Width",
  description: "Fixed pixel widths prevent responsive layouts",
  category: "mobile",
  weight: 7,
  run: ({ $ }) => {
    const fixedWidth = $('body, main, [role="main"]').filter((_, el) => {
      const style = $(el).attr("style") ?? "";
      return /width:\s*\d{4,}px/.test(style);
    }).length;
    if (fixedWidth > 0) return warn("mobile-content-width", "Fixed large pixel width found on main content area \u2014 use max-width or percentages");
    return pass("mobile-content-width", "No problematic fixed widths detected");
  }
}));
registerRule(defineRule({
  id: "mobile-tap-targets",
  name: "Tap Target Spacing",
  description: "Links and buttons should not be too densely packed",
  category: "mobile",
  weight: 4,
  run: ({ $ }) => {
    const totalLinks = $("a, button").length;
    const textContent = $("body").text().trim().split(/\s+/).length;
    if (totalLinks > 0 && textContent > 0) {
      const density = totalLinks / (textContent / 100);
      if (density > 20) return warn("mobile-tap-targets", `High link/button density (${Math.round(density)} per 100 words) \u2014 tap targets may be too close on mobile`);
    }
    return pass("mobile-tap-targets", "Tap target density appears acceptable");
  }
}));
registerRule(defineRule({
  id: "mobile-responsive-images",
  name: "Responsive Image Handling",
  description: "Images should scale with their container on mobile",
  category: "mobile",
  weight: 4,
  run: ({ $ }) => {
    const fixedImages = $("img").filter((_, el) => {
      const style = $(el).attr("style") ?? "";
      const width = $(el).attr("width") ?? "";
      return /width:\s*\d{4,}px/.test(style) || parseInt(width) > 1200;
    }).length;
    if (fixedImages > 0) return warn("mobile-responsive-images", `${fixedImages} image${fixedImages > 1 ? "s" : ""} with very large fixed width \u2014 add max-width: 100%`);
    return pass("mobile-responsive-images", "No oversized fixed-width images detected");
  }
}));

// src/rules/redirect.ts
registerRule(defineRule({
  id: "redirect-chain-length",
  name: "Redirect Chain Length",
  description: "Each redirect hop adds latency and dilutes PageRank",
  category: "redirect",
  weight: 10,
  run: ({ redirectChain }) => {
    const chain = redirectChain ?? [];
    if (chain.length === 0) return pass("redirect-chain-length", "No redirect chain detected");
    if (chain.length === 1) return pass("redirect-chain-length", "1 redirect (acceptable)");
    if (chain.length === 2) return warn("redirect-chain-length", "2 redirect hops \u2014 consider reducing to 1 or 0");
    return fail("redirect-chain-length", `${chain.length} redirect hops \u2014 each adds latency and leaks PageRank`, { hops: chain.length });
  }
}));
registerRule(defineRule({
  id: "redirect-https-enforced",
  name: "HTTP Redirects to HTTPS",
  description: "HTTP requests should permanently redirect (301) to HTTPS",
  category: "redirect",
  weight: 10,
  run: ({ url, redirectChain }) => {
    if (!url.startsWith("https://")) return fail("redirect-https-enforced", "Final URL is not HTTPS");
    const chain = redirectChain ?? [];
    const httpToHttps = chain.some(
      (entry, i) => entry.url.startsWith("http://") && !entry.url.startsWith("https://") && (chain[i + 1]?.url.startsWith("https://") || url.startsWith("https://"))
    );
    if (httpToHttps) return pass("redirect-https-enforced", "HTTP correctly redirects to HTTPS");
    return pass("redirect-https-enforced", "HTTPS in use");
  }
}));
registerRule(defineRule({
  id: "redirect-www-consistent",
  name: "www vs non-www Consistent",
  description: "Site should canonicalize to either www or non-www, not both",
  category: "redirect",
  weight: 6,
  run: ({ url, $ }) => {
    const canonical = $('link[rel="canonical"]').attr("href");
    if (!canonical) return warn("redirect-www-consistent", "No canonical \u2014 cannot verify www consistency");
    const urlHasWww = url.includes("://www.");
    const canonicalHasWww = canonical.includes("://www.");
    if (urlHasWww !== canonicalHasWww) {
      return warn("redirect-www-consistent", `URL uses ${urlHasWww ? "www" : "non-www"} but canonical uses ${canonicalHasWww ? "www" : "non-www"} \u2014 ensure redirect is consistent`);
    }
    return pass("redirect-www-consistent", `www preference consistent: ${urlHasWww ? "www" : "non-www"}`);
  }
}));
registerRule(defineRule({
  id: "redirect-canonical-mismatch",
  name: "No Canonical-Redirect Mismatch",
  description: "Redirect destination should match the canonical URL",
  category: "redirect",
  weight: 7,
  run: ({ url, $, redirectChain }) => {
    const canonical = $('link[rel="canonical"]').attr("href")?.trim();
    if (!canonical) return warn("redirect-canonical-mismatch", "No canonical to compare");
    const chain = redirectChain ?? [];
    if (chain.length === 0) return pass("redirect-canonical-mismatch", "No redirects to compare");
    try {
      const canonicalUrl = new URL(canonical);
      const pageUrl = new URL(url);
      if (canonicalUrl.pathname !== pageUrl.pathname) {
        return warn("redirect-canonical-mismatch", `Canonical path (${canonicalUrl.pathname}) differs from page path (${pageUrl.pathname})`);
      }
    } catch {
    }
    return pass("redirect-canonical-mismatch", "Redirect destination and canonical are consistent");
  }
}));

// src/rules/url.ts
registerRule(defineRule({
  id: "url-length",
  name: "URL Length",
  description: "URLs should be concise \u2014 under 100 characters is ideal",
  category: "url",
  weight: 6,
  run: ({ url }) => {
    const len = url.length;
    if (len > 200) return fail("url-length", `URL is ${len} chars \u2014 extremely long URLs can be truncated in SERPs`, { length: len });
    if (len > 100) return warn("url-length", `URL is ${len} chars \u2014 shorter is better for SERPs and sharing`, { length: len });
    return pass("url-length", `URL length: ${len} chars`);
  }
}));
registerRule(defineRule({
  id: "url-special-chars",
  name: "No Problematic URL Characters",
  description: "URLs should use hyphens, not underscores or encoded characters",
  category: "url",
  weight: 5,
  run: ({ url }) => {
    try {
      const pathname = new URL(url).pathname;
      if (pathname.includes("_")) return warn("url-special-chars", "URL contains underscores \u2014 use hyphens instead (Google treats underscores as word joiners)");
      if (/%[0-9a-f]{2}/i.test(pathname)) return warn("url-special-chars", "URL contains percent-encoded characters \u2014 use clean ASCII slugs");
      if (/[A-Z]/.test(pathname)) return warn("url-special-chars", "URL contains uppercase letters \u2014 use lowercase for consistency");
      return pass("url-special-chars", "URL uses clean characters");
    } catch {
      return warn("url-special-chars", "Could not parse URL for character analysis");
    }
  }
}));
registerRule(defineRule({
  id: "url-descriptive",
  name: "URL Contains Descriptive Keywords",
  description: "URL slug should describe the page content",
  category: "url",
  weight: 6,
  run: ({ url }) => {
    try {
      const pathname = new URL(url).pathname;
      if (pathname === "/" || pathname === "") return pass("url-descriptive", "Homepage \u2014 no slug required");
      const hasId = /\/\d{5,}(?:\/|$)/.test(pathname);
      const hasGuid = /\/[0-9a-f]{8}-[0-9a-f]{4}/i.test(pathname);
      if (hasId || hasGuid) return warn("url-descriptive", "URL uses numeric ID or GUID instead of descriptive slug");
      const segments = pathname.split("/").filter(Boolean);
      const lastSegment = segments[segments.length - 1] ?? "";
      if (lastSegment.length < 3) return warn("url-descriptive", `URL slug "${lastSegment}" is very short \u2014 use a descriptive keyword slug`);
      return pass("url-descriptive", `URL slug: ${lastSegment}`);
    } catch {
      return warn("url-descriptive", "Could not parse URL slug");
    }
  }
}));
registerRule(defineRule({
  id: "url-params-minimal",
  name: "Minimal URL Parameters",
  description: "Excessive query parameters create duplicate content and crawl waste",
  category: "url",
  weight: 4,
  run: ({ url }) => {
    try {
      const params = new URL(url).searchParams;
      const count = Array.from(params.keys()).length;
      if (count > 5) return warn("url-params-minimal", `${count} URL parameters \u2014 excessive params risk duplicate content`);
      if (count > 0) return pass("url-params-minimal", `${count} URL parameter${count > 1 ? "s" : ""}`);
      return pass("url-params-minimal", "No URL parameters");
    } catch {
      return warn("url-params-minimal", "Could not parse URL parameters");
    }
  }
}));
registerRule(defineRule({
  id: "url-lowercase",
  name: "URL is Lowercase",
  description: "Uppercase URLs create duplicate content with their lowercase variants",
  category: "url",
  weight: 4,
  run: ({ url }) => {
    try {
      const pathname = new URL(url).pathname;
      if (pathname !== pathname.toLowerCase()) {
        return fail("url-lowercase", `URL contains uppercase: ${pathname} \u2014 redirect to lowercase version`);
      }
      return pass("url-lowercase", "URL is lowercase");
    } catch {
      return warn("url-lowercase", "Could not parse URL for case analysis");
    }
  }
}));

// src/rules/a11y.ts
registerRule(defineRule({
  id: "a11y-img-alt",
  name: "Images Have Alt Text",
  description: "All img elements must have an alt attribute",
  category: "a11y",
  weight: 10,
  run: ({ images }) => {
    if (images.length === 0) return pass("a11y-img-alt", "No images found");
    const missing = images.filter((img) => !img.hasAlt).length;
    if (missing === 0) return pass("a11y-img-alt", `All ${images.length} images have alt attributes`);
    if (missing / images.length > 0.3) return fail("a11y-img-alt", `${missing}/${images.length} images missing alt \u2014 accessibility failure (WCAG 1.1.1)`, { missing });
    return warn("a11y-img-alt", `${missing}/${images.length} images missing alt attribute`);
  }
}));
registerRule(defineRule({
  id: "a11y-heading-order",
  name: "Heading Order",
  description: "Headings must not skip levels for screen reader navigation",
  category: "a11y",
  weight: 8,
  run: ({ $ }) => {
    const levels = [];
    $("h1, h2, h3, h4, h5, h6").each((_, el) => {
      levels.push(parseInt(el.tagName[1]));
    });
    for (let i = 1; i < levels.length; i++) {
      if (levels[i] - levels[i - 1] > 1) {
        return warn("a11y-heading-order", `Heading order skips from H${levels[i - 1]} to H${levels[i]} \u2014 causes screen reader confusion`);
      }
    }
    return pass("a11y-heading-order", "Heading order is sequential");
  }
}));
registerRule(defineRule({
  id: "a11y-form-labels",
  name: "Form Inputs Have Labels",
  description: "Every form input must have an associated label",
  category: "a11y",
  weight: 8,
  run: ({ $ }) => {
    const inputs = $('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"])');
    if (inputs.length === 0) return pass("a11y-form-labels", "No form inputs found");
    const unlabeled = inputs.filter((_, el) => {
      const id = $(el).attr("id");
      const ariaLabel = $(el).attr("aria-label");
      const ariaLabelledby = $(el).attr("aria-labelledby");
      const hasLabel = id ? $(`label[for="${id}"]`).length > 0 : false;
      return !hasLabel && !ariaLabel && !ariaLabelledby;
    }).length;
    if (unlabeled > 0) return warn("a11y-form-labels", `${unlabeled}/${inputs.length} input${unlabeled > 1 ? "s" : ""} without label, aria-label, or aria-labelledby`);
    return pass("a11y-form-labels", `All ${inputs.length} inputs have labels`);
  }
}));
registerRule(defineRule({
  id: "a11y-landmark-regions",
  name: "Landmark Regions",
  description: "Page should have main, nav, and header/footer landmark regions",
  category: "a11y",
  weight: 6,
  run: ({ $ }) => {
    const hasMain = $('main, [role="main"]').length > 0;
    const hasNav = $('nav, [role="navigation"]').length > 0;
    const missing = [!hasMain && "main", !hasNav && "nav"].filter(Boolean);
    if (missing.length > 0) return warn("a11y-landmark-regions", `Missing landmark regions: ${missing.join(", ")} \u2014 required for screen reader navigation`);
    return pass("a11y-landmark-regions", "Main and nav landmark regions present");
  }
}));
registerRule(defineRule({
  id: "a11y-link-purpose",
  name: "Link Purpose from Text",
  description: "Links should be distinguishable by their text alone (WCAG 2.4.4)",
  category: "a11y",
  weight: 7,
  run: ({ links }) => {
    const GENERIC = /* @__PURE__ */ new Set(["click here", "here", "more", "read more", "link", "this link", "go"]);
    const generic = links.filter((l) => GENERIC.has(l.text.toLowerCase().trim())).length;
    if (generic > 3) return fail("a11y-link-purpose", `${generic} links with generic text (e.g., "click here") \u2014 violates WCAG 2.4.4`, { count: generic });
    if (generic > 0) return warn("a11y-link-purpose", `${generic} link${generic > 1 ? "s" : ""} with generic anchor text`);
    return pass("a11y-link-purpose", "Links have descriptive text");
  }
}));
registerRule(defineRule({
  id: "a11y-button-labels",
  name: "Buttons Have Accessible Labels",
  description: "Buttons must have visible text or aria-label",
  category: "a11y",
  weight: 6,
  run: ({ $ }) => {
    const buttons = $("button");
    if (buttons.length === 0) return pass("a11y-button-labels", "No buttons found");
    const unlabeled = buttons.filter((_, el) => {
      const text = $(el).text().trim();
      const ariaLabel = $(el).attr("aria-label");
      const ariaLabelledby = $(el).attr("aria-labelledby");
      return !text && !ariaLabel && !ariaLabelledby;
    }).length;
    if (unlabeled > 0) return warn("a11y-button-labels", `${unlabeled}/${buttons.length} button${unlabeled > 1 ? "s" : ""} without accessible label`);
    return pass("a11y-button-labels", `All ${buttons.length} buttons have labels`);
  }
}));
registerRule(defineRule({
  id: "a11y-skip-nav",
  name: "Skip Navigation Link",
  description: "A skip-to-main-content link helps keyboard users bypass navigation",
  category: "a11y",
  weight: 4,
  run: ({ $ }) => {
    const skipLink = $('a[href="#main"], a[href="#content"], a[href="#main-content"]').length > 0 || $("a").filter((_, el) => /skip|jump to main|skip to content/i.test($(el).text())).length > 0;
    if (!skipLink) return warn("a11y-skip-nav", "No skip-to-main-content link \u2014 add one as the first focusable element");
    return pass("a11y-skip-nav", "Skip navigation link present");
  }
}));
registerRule(defineRule({
  id: "a11y-tabindex",
  name: "No Positive tabindex Values",
  description: "Positive tabindex values create confusing focus order",
  category: "a11y",
  weight: 4,
  run: ({ $ }) => {
    const positive = $("[tabindex]").filter((_, el) => {
      const val = parseInt($(el).attr("tabindex") ?? "0");
      return val > 0;
    }).length;
    if (positive > 0) return warn("a11y-tabindex", `${positive} element${positive > 1 ? "s" : ""} with positive tabindex \u2014 this disrupts natural focus order`);
    return pass("a11y-tabindex", "No positive tabindex values");
  }
}));

// src/rules/js.ts
registerRule(defineRule({
  id: "js-render-blocking",
  name: "Render-Blocking JavaScript",
  description: "JavaScript in <head> without async/defer delays page rendering",
  category: "js",
  weight: 12,
  run: ({ $ }) => {
    const blocking = [];
    $("head script[src]").each((_, el) => {
      if (!$(el).attr("async") && !$(el).attr("defer") && $(el).attr("type") !== "module") {
        blocking.push($(el).attr("src") ?? "(inline)");
      }
    });
    if (blocking.length === 0) return pass("js-render-blocking", "No render-blocking scripts in <head>");
    if (blocking.length > 3) return fail("js-render-blocking", `${blocking.length} render-blocking scripts \u2014 add async or defer`, { scripts: blocking });
    return warn("js-render-blocking", `${blocking.length} render-blocking script${blocking.length > 1 ? "s" : ""}`);
  }
}));
registerRule(defineRule({
  id: "js-csr-detection",
  name: "Client-Side Rendering Detection",
  description: "CSR pages may be invisible to crawlers that do not execute JavaScript",
  category: "js",
  weight: 10,
  run: ({ html, $ }) => {
    const bodyText = $("body").text().trim().split(/\s+/).length;
    const hasAppRoot = html.includes('id="app"') || html.includes('id="root"') || html.includes('id="__next"');
    const hasHydration = html.includes("__NEXT_DATA__") || html.includes("window.__nuxt__") || html.includes("window.__INITIAL_STATE__");
    if (hasAppRoot && bodyText < 100) {
      return warn("js-csr-detection", "Client-side rendering detected with minimal static content \u2014 verify SSR/SSG is enabled for search visibility");
    }
    if (hasHydration) return pass("js-csr-detection", "Server-side rendering detected (hydration markers present)");
    return pass("js-csr-detection", `Static content sufficient (${bodyText} words)`);
  }
}));
registerRule(defineRule({
  id: "js-external-count",
  name: "External Script Count",
  description: "Excessive third-party scripts add request overhead and slow TTI",
  category: "js",
  weight: 6,
  run: ({ $, url }) => {
    let origin;
    try {
      origin = new URL(url).origin;
    } catch {
      origin = "";
    }
    const external = $("script[src]").filter((_, el) => {
      const src = $(el).attr("src") ?? "";
      return src.startsWith("http") && !src.startsWith(origin);
    }).length;
    if (external > 10) return fail("js-external-count", `${external} external scripts \u2014 excessive third-party JS slows TTI`);
    if (external > 6) return warn("js-external-count", `${external} external scripts \u2014 audit for non-essential trackers`);
    return pass("js-external-count", `${external} external script${external !== 1 ? "s" : ""}`);
  }
}));

// src/rules/i18n.ts
registerRule(defineRule({
  id: "i18n-lang-attribute",
  name: "HTML lang Attribute (i18n)",
  description: "The lang attribute must match the content language",
  category: "i18n",
  weight: 10,
  run: ({ $ }) => {
    const lang = $("html").attr("lang");
    if (!lang) return fail("i18n-lang-attribute", "No lang attribute on <html> \u2014 required for language detection");
    const valid = /^[a-z]{2,3}(-[A-Z]{2,3})?$/.test(lang);
    if (!valid) return warn("i18n-lang-attribute", `lang="${lang}" may not be a valid BCP 47 tag`);
    return pass("i18n-lang-attribute", `lang="${lang}"`);
  }
}));
registerRule(defineRule({
  id: "i18n-hreflang-valid",
  name: "hreflang Tags Are Valid",
  description: "hreflang tags must use valid language-region codes and be self-referencing",
  category: "i18n",
  weight: 8,
  run: ({ $ }) => {
    const hreflangs = $("link[hreflang]");
    if (hreflangs.length === 0) return pass("i18n-hreflang-valid", "No hreflang tags \u2014 not required for single-language sites");
    const hasSelf = hreflangs.filter((_, el) => {
      const hl = $(el).attr("hreflang") ?? "";
      return hl === "x-default" || hl.length >= 2;
    }).length;
    if (hasSelf === 0) return warn("i18n-hreflang-valid", "hreflang tags present but no x-default or valid language codes");
    return pass("i18n-hreflang-valid", `${hreflangs.length} hreflang tag${hreflangs.length > 1 ? "s" : ""}`);
  }
}));
registerRule(defineRule({
  id: "i18n-charset-utf8",
  name: "UTF-8 Charset",
  description: "UTF-8 is the only charset that handles all languages",
  category: "i18n",
  weight: 8,
  run: ({ $ }) => {
    const charset = $("meta[charset]").attr("charset")?.toLowerCase().replace("-", "");
    if (!charset) return warn("i18n-charset-utf8", 'No charset declaration \u2014 add <meta charset="utf-8">');
    if (charset !== "utf8") return warn("i18n-charset-utf8", `Charset "${charset}" \u2014 use UTF-8 for maximum language support`);
    return pass("i18n-charset-utf8", "UTF-8 charset declared");
  }
}));

// src/rules/htmlval.ts
registerRule(defineRule({
  id: "htmlval-doctype",
  name: "HTML5 Doctype Present",
  description: "<!DOCTYPE html> is required for standards mode rendering",
  category: "htmlval",
  weight: 10,
  run: ({ html }) => {
    if (/^\s*<!doctype\s+html\s*>/i.test(html.trim())) return pass("htmlval-doctype", "HTML5 doctype present");
    if (/<!doctype/i.test(html)) return warn("htmlval-doctype", "Doctype found but not HTML5 \u2014 use <!DOCTYPE html>");
    return fail("htmlval-doctype", "No doctype declaration \u2014 page renders in quirks mode");
  }
}));
registerRule(defineRule({
  id: "htmlval-charset-early",
  name: "Charset Declared Early",
  description: "Charset meta tag must appear within the first 1024 bytes",
  category: "htmlval",
  weight: 7,
  run: ({ html }) => {
    const first1024 = html.slice(0, 1024);
    const hasCharset = /<meta[^>]+charset/i.test(first1024);
    if (!hasCharset) {
      const hasAnywhere = /<meta[^>]+charset/i.test(html);
      if (hasAnywhere) return warn("htmlval-charset-early", "Charset meta appears after 1024 bytes \u2014 move it to the top of <head>");
      return fail("htmlval-charset-early", 'No charset declaration found \u2014 add <meta charset="utf-8"> as first child of <head>');
    }
    return pass("htmlval-charset-early", "Charset declared within first 1024 bytes");
  }
}));
registerRule(defineRule({
  id: "htmlval-meta-charset-unique",
  name: "Single Charset Declaration",
  description: "Multiple charset declarations can cause parsing inconsistencies",
  category: "htmlval",
  weight: 5,
  run: ({ $ }) => {
    const count = $("meta[charset]").length + $('meta[http-equiv="Content-Type"]').length;
    if (count > 1) return warn("htmlval-meta-charset-unique", `${count} charset declarations found \u2014 remove duplicates`);
    return pass("htmlval-meta-charset-unique", "Single charset declaration");
  }
}));
registerRule(defineRule({
  id: "htmlval-duplicate-title",
  name: "Single Title Tag",
  description: "Multiple title tags cause unpredictable SERP titles",
  category: "htmlval",
  weight: 6,
  run: ({ $ }) => {
    const count = $("title").length;
    if (count > 1) return fail("htmlval-duplicate-title", `${count} <title> tags found \u2014 only one is valid`);
    return pass("htmlval-duplicate-title", "Single title tag");
  }
}));

// src/rules/legal.ts
registerRule(defineRule({
  id: "legal-privacy-policy",
  name: "Privacy Policy Link",
  description: "Privacy policy link is legally required in most jurisdictions (GDPR, CCPA)",
  category: "legal",
  weight: 8,
  run: ({ links }) => {
    const privacyLink = links.find(
      (l) => /privacy(?:-policy)?/i.test(l.href) || /privacy\s*policy/i.test(l.text)
    );
    if (!privacyLink) return warn("legal-privacy-policy", "No privacy policy link found \u2014 required by GDPR, CCPA, and most platform ToS");
    return pass("legal-privacy-policy", "Privacy policy link present");
  }
}));
registerRule(defineRule({
  id: "legal-cookie-notice",
  name: "Cookie Consent Signal",
  description: "Sites using analytics cookies need a consent mechanism (GDPR)",
  category: "legal",
  weight: 5,
  run: ({ html, $ }) => {
    const hasCookieBanner = html.toLowerCase().includes("cookie") && (html.toLowerCase().includes("consent") || html.toLowerCase().includes("accept") || html.toLowerCase().includes("gdpr") || $('[id*="cookie"], [class*="cookie"], [id*="consent"], [class*="consent"]').length > 0);
    if (hasCookieBanner) return pass("legal-cookie-notice", "Cookie consent mechanism detected");
    const usesAnalytics = html.includes("google-analytics") || html.includes("gtag") || html.includes("_ga") || html.includes("fbq(");
    if (usesAnalytics) return warn("legal-cookie-notice", "Analytics detected but no cookie consent banner found \u2014 GDPR compliance risk");
    return pass("legal-cookie-notice", "No tracking detected requiring consent banner");
  }
}));
registerRule(defineRule({
  id: "legal-terms-link",
  name: "Terms of Service Link",
  description: "Sites with accounts or payments must link to their Terms of Service",
  category: "legal",
  weight: 4,
  run: ({ links }) => {
    const termsLink = links.find(
      (l) => /terms(?:-of-(?:service|use))?/i.test(l.href) || /terms\s*of\s*(service|use)/i.test(l.text) || /\btos\b/i.test(l.text)
    );
    if (!termsLink) return warn("legal-terms-link", "No Terms of Service link found \u2014 required if you have user accounts or payments");
    return pass("legal-terms-link", "Terms of Service link present");
  }
}));

// src/auditor.ts
var DEFAULT_TIMEOUT = 15e3;
var USER_AGENT = "Mozilla/5.0 (compatible; seobeast-audit/0.1; +https://seobeast.co/audit)";
var Auditor = class {
  options;
  constructor(options = {}) {
    this.options = {
      timeout: DEFAULT_TIMEOUT,
      measureCwv: false,
      ...options
    };
  }
  async audit(url) {
    const startTime = Date.now();
    const { html, headers, statusCode, redirectChain } = await this.fetchPage(url);
    const $ = cheerio.load(html);
    const context = this.buildContext(url, html, $, headers, statusCode, redirectChain);
    await this.enrichContext(context, url);
    const categoryIds = this.getSelectedCategories();
    const categoryResults = await this.runAllCategories(context, categoryIds);
    return buildAuditResult(url, categoryResults, CATEGORIES, (/* @__PURE__ */ new Date()).toISOString(), 1, Date.now() - startTime);
  }
  async auditWithCrawl(url, maxPages = 10, concurrency = 3) {
    const startTime = Date.now();
    const origin = new URL(url).origin;
    const visited = /* @__PURE__ */ new Set();
    const queue = [url];
    const pageResults = [];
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
        context.robotsTxtContent = robotsTxt ?? void 0;
        context.sitemapContent = sitemapContent ?? void 0;
        context.aiCrawlerRules = this.parseAiCrawlerRules(robotsTxt);
        this.discoverLinks(context, queue, origin, visited);
        const categoryIds = this.getSelectedCategories();
        const categoryResults = await this.runAllCategories(context, categoryIds);
        const result = buildAuditResult(pageUrl, categoryResults, CATEGORIES, (/* @__PURE__ */ new Date()).toISOString(), 1, 0);
        this.options.onPageComplete?.(pageUrl, result);
        return result;
      }));
      for (const r of results) {
        if (r.status === "fulfilled") pageResults.push(r.value);
      }
    }
    if (pageResults.length === 0) return this.audit(url);
    return this.aggregateCrawlResults(url, pageResults, startTime);
  }
  async fetchPage(url) {
    const fetchFn = this.options.fetchFn ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeout);
    const redirectChain = [];
    try {
      const response = await fetchFn(url, {
        signal: controller.signal,
        headers: { "User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "en" },
        redirect: "follow"
      });
      const html = await response.text();
      const headers = {};
      response.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
      return { html, headers, statusCode: response.status, redirectChain };
    } finally {
      clearTimeout(timer);
    }
  }
  buildContext(url, html, $, headers, statusCode, redirectChain) {
    const parsedUrl = (() => {
      try {
        return new URL(url);
      } catch {
        return new URL("https://unknown.invalid");
      }
    })();
    const links = [];
    const invalidLinks = [];
    const specialLinks = [];
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href") ?? "";
      const text = $(el).text().trim().replace(/\s+/g, " ");
      const rel = $(el).attr("rel") ?? "";
      if (!href) {
        invalidLinks.push({ href, text, reason: "empty" });
        return;
      }
      if (href.startsWith("javascript:")) {
        invalidLinks.push({ href, text, reason: "javascript" });
        return;
      }
      if (href.startsWith("tel:")) {
        const val = href.slice(4);
        specialLinks.push({ type: "tel", href, value: val, text, isValid: /^\+?[\d\s()-]{7,}$/.test(val) });
        return;
      }
      if (href.startsWith("mailto:")) {
        const val = href.slice(7);
        specialLinks.push({ type: "mailto", href, value: val, text, isValid: /@/.test(val) });
        return;
      }
      let absolute = href;
      try {
        absolute = new URL(href, url).href;
      } catch {
        invalidLinks.push({ href, text, reason: "malformed" });
        return;
      }
      links.push({ href: absolute, text, isInternal: new URL(absolute).origin === parsedUrl.origin, isNoFollow: rel.includes("nofollow") });
    });
    const images = [];
    $("img").each((_, el) => {
      const src = $(el).attr("src") ?? "";
      const alt = $(el).attr("alt") ?? "";
      images.push({
        src,
        alt,
        hasAlt: $(el).is("[alt]"),
        width: $(el).attr("width"),
        height: $(el).attr("height"),
        isLazyLoaded: $(el).attr("loading") === "lazy",
        loading: $(el).attr("loading")
      });
    });
    const figures = [];
    $("figure").each((_, el) => {
      const cap = $(el).find("figcaption");
      figures.push({ hasFigcaption: cap.length > 0, imageCount: $(el).find("img").length, captionText: cap.text().trim() || void 0 });
    });
    const inlineSvgs = [];
    $("svg").each((_, el) => {
      const markup = $.html(el);
      inlineSvgs.push({ sizeBytes: markup.length, hasViewBox: !!$(el).attr("viewBox"), hasTitle: $(el).find("title").length > 0, snippet: markup.slice(0, 100) });
    });
    const pictureElements = [];
    $("picture").each((_, el) => {
      const sources = $(el).find("source");
      const img = $(el).find("img");
      pictureElements.push({
        hasImgFallback: img.length > 0,
        sourceCount: sources.length,
        imgSrc: img.attr("src"),
        sourceTypes: sources.map((_2, s) => $(s).attr("type") ?? "").get()
      });
    });
    return {
      url,
      html,
      $,
      headers,
      statusCode,
      responseTime: 0,
      cwv: {},
      links,
      images,
      invalidLinks,
      specialLinks,
      figures,
      inlineSvgs,
      pictureElements,
      redirectChain
    };
  }
  async enrichContext(context, url) {
    try {
      const origin = new URL(url).origin;
      context.robotsTxtContent = await this.tryFetchText(`${origin}/robots.txt`) ?? void 0;
      context.aiCrawlerRules = this.parseAiCrawlerRules(context.robotsTxtContent);
      const sitemapUrl = context.robotsTxtContent ? this.extractSitemapUrl(context.robotsTxtContent) : `${origin}/sitemap.xml`;
      if (sitemapUrl) {
        context.sitemapContent = await this.tryFetchText(sitemapUrl) ?? void 0;
        if (context.sitemapContent) {
          context.sitemapUrls = this.extractSitemapUrls(context.sitemapContent);
        }
      }
      context.llmsTxtContent = await this.tryFetchText(`${origin}/llms.txt`) ?? void 0;
    } catch {
    }
  }
  parseAiCrawlerRules(robotsTxt) {
    const crawlers = ["gptbot", "claudebot", "anthropic-ai", "perplexitybot", "oai-searchbot"];
    const result = {};
    if (!robotsTxt) {
      crawlers.forEach((c) => result[c] = "unknown");
      return result;
    }
    const lines = robotsTxt.split("\n").map((l) => l.trim());
    let currentAgents = [];
    let disallowsRoot = false;
    for (const line of lines) {
      if (!line || line.startsWith("#")) {
        currentAgents = [];
        disallowsRoot = false;
        continue;
      }
      const [key, ...rest] = line.split(":");
      const value = rest.join(":").trim();
      if (key.toLowerCase() === "user-agent") currentAgents.push(value.toLowerCase());
      else if (key.toLowerCase() === "disallow" && (value === "/" || value === "/*")) disallowsRoot = true;
    }
    crawlers.forEach((c) => result[c] = "allowed");
    return result;
  }
  extractSitemapUrl(robotsTxt) {
    const match = robotsTxt.match(/^sitemap:\s*(.+)$/im);
    return match?.[1]?.trim() ?? null;
  }
  extractSitemapUrls(sitemapXml) {
    const matches = sitemapXml.match(/<loc>(.*?)<\/loc>/gi) ?? [];
    return matches.map((m) => m.replace(/<\/?loc>/g, "").trim()).slice(0, 500);
  }
  async tryFetchText(url) {
    try {
      const fetchFn = this.options.fetchFn ?? fetch;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5e3);
      try {
        const res = await fetchFn(url, { signal: controller.signal, headers: { "User-Agent": USER_AGENT } });
        if (!res.ok) return null;
        return await res.text();
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return null;
    }
  }
  discoverLinks(context, queue, origin, visited) {
    for (const link of context.links) {
      if (link.isInternal && !visited.has(link.href)) {
        try {
          const u = new URL(link.href);
          if (u.origin === origin && !u.pathname.match(/\.(pdf|jpg|jpeg|png|gif|svg|css|js|xml|txt|zip)$/i)) {
            queue.push(link.href);
          }
        } catch {
        }
      }
    }
  }
  getSelectedCategories() {
    const selected = this.options.categories;
    if (!selected || selected.length === 0) return CATEGORIES.map((c) => c.id);
    return selected.filter((id) => CATEGORY_MAP.has(id));
  }
  async runAllCategories(context, categoryIds) {
    const results = [];
    for (const categoryId of categoryIds) {
      const category = CATEGORY_MAP.get(categoryId);
      if (!category) continue;
      this.options.onCategoryStart?.(categoryId, category.name);
      const rules2 = getRulesByCategory(categoryId);
      const ruleResults = await Promise.all(
        rules2.map(async (rule) => {
          try {
            const result = await rule.run(context);
            const weighted = { ...result, ruleWeight: rule.weight };
            this.options.onRuleComplete?.(rule.id, weighted);
            return weighted;
          } catch (err) {
            const errorResult = { ruleId: rule.id, status: "warn", message: `Rule error: ${err instanceof Error ? err.message : "unknown"}`, score: 50, ruleWeight: rule.weight };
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
  aggregateCrawlResults(url, pageResults, startTime) {
    const categoryMap = /* @__PURE__ */ new Map();
    for (const page of pageResults) {
      for (const cat of page.categoryResults) {
        if (!categoryMap.has(cat.categoryId)) categoryMap.set(cat.categoryId, []);
        categoryMap.get(cat.categoryId).push(cat);
      }
    }
    const aggregated = [];
    for (const [categoryId, catResults] of categoryMap) {
      const allRuleResults = catResults.flatMap((r) => r.results);
      aggregated.push(buildCategoryResult(categoryId, allRuleResults));
    }
    return buildAuditResult(url, aggregated, CATEGORIES, (/* @__PURE__ */ new Date()).toISOString(), pageResults.length, Date.now() - startTime);
  }
};
function createAuditor(options = {}) {
  return new Auditor(options);
}
export {
  Auditor,
  CATEGORIES,
  CATEGORY_MAP,
  buildAuditResult,
  buildCategoryResult,
  calculateCategoryScore,
  calculateOverallScore,
  createAuditor,
  defineRule,
  fail,
  getAllRules,
  getRuleById,
  getRuleCount,
  getRulesByCategory,
  gradeFromScore,
  pass,
  registerRule,
  warn
};
//# sourceMappingURL=index.js.map