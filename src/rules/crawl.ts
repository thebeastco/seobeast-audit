import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'crawl-robots-txt-accessible',
  name: 'robots.txt Accessible',
  description: 'robots.txt must be accessible at the root domain',
  category: 'crawl',
  weight: 10,
  run: ({ robotsTxtContent }) => {
    if (robotsTxtContent === undefined) return warn('crawl-robots-txt-accessible', 'robots.txt was not fetched');
    if (!robotsTxtContent) return warn('crawl-robots-txt-accessible', 'robots.txt is empty — add at minimum a Sitemap directive');
    return pass('crawl-robots-txt-accessible', 'robots.txt accessible and non-empty');
  },
}));

registerRule(defineRule({
  id: 'crawl-robots-not-blocking-all',
  name: 'robots.txt Not Blocking All Crawlers',
  description: 'robots.txt should not disallow all crawler access',
  category: 'crawl',
  weight: 15,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn('crawl-robots-not-blocking-all', 'robots.txt unavailable');
    const blocksAll = /user-agent:\s*\*[\s\S]*?disallow:\s*\/[ \t]*(?:\r?\n|$)/im.test(robotsTxtContent);
    if (blocksAll) return fail('crawl-robots-not-blocking-all', 'robots.txt blocks all crawlers with "Disallow: /" — site is not indexable');
    return pass('crawl-robots-not-blocking-all', 'robots.txt does not block all crawlers');
  },
}));

registerRule(defineRule({
  id: 'crawl-robots-not-blocking-assets',
  name: 'robots.txt Not Blocking CSS/JS',
  description: 'robots.txt should not block CSS or JS files needed for rendering',
  category: 'crawl',
  weight: 8,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn('crawl-robots-not-blocking-assets', 'robots.txt unavailable');
    const blocksCss = /disallow:.*\.css/i.test(robotsTxtContent);
    const blocksJs = /disallow:.*\.js/i.test(robotsTxtContent);
    if (blocksCss || blocksJs) {
      return fail('crawl-robots-not-blocking-assets', `robots.txt blocks ${[blocksCss && 'CSS', blocksJs && 'JS'].filter(Boolean).join(' and ')} — Googlebot cannot render the page correctly`);
    }
    return pass('crawl-robots-not-blocking-assets', 'CSS and JS not blocked in robots.txt');
  },
}));

registerRule(defineRule({
  id: 'crawl-sitemap-present',
  name: 'Sitemap Present',
  description: 'An XML sitemap helps search engines discover pages',
  category: 'crawl',
  weight: 20,
  run: ({ sitemapContent, robotsTxtContent }) => {
    if (sitemapContent) return pass('crawl-sitemap-present', 'Sitemap accessible');
    const inRobots = robotsTxtContent && /sitemap:/i.test(robotsTxtContent);
    if (inRobots) return warn('crawl-sitemap-present', 'Sitemap referenced in robots.txt but not fetched — verify URL is correct');
    return fail('crawl-sitemap-present', 'No sitemap found — submit one via Google Search Console');
  },
}));

registerRule(defineRule({
  id: 'crawl-sitemap-in-robots',
  name: 'Sitemap Declared in robots.txt',
  description: 'robots.txt should include a Sitemap: directive',
  category: 'crawl',
  weight: 5,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn('crawl-sitemap-in-robots', 'robots.txt unavailable');
    if (!/sitemap:/i.test(robotsTxtContent)) {
      return warn('crawl-sitemap-in-robots', 'Sitemap URL not declared in robots.txt — add "Sitemap: https://example.com/sitemap.xml"');
    }
    return pass('crawl-sitemap-in-robots', 'Sitemap URL declared in robots.txt');
  },
}));

registerRule(defineRule({
  id: 'crawl-meta-noindex',
  name: 'Page Not Noindexed',
  description: 'meta robots noindex prevents page from appearing in search results',
  category: 'crawl',
  weight: 12,
  run: ({ $ }) => {
    const robots = $('meta[name="robots"]').attr('content')?.toLowerCase() ?? '';
    const xRobots = '';
    if (robots.includes('noindex')) {
      return fail('crawl-meta-noindex', 'Page has meta noindex — excluded from search results');
    }
    return pass('crawl-meta-noindex', 'Page is indexable');
  },
}));

registerRule(defineRule({
  id: 'crawl-meta-nofollow',
  name: 'Page Not Nofollowed',
  description: 'meta nofollow prevents PageRank from flowing through page links',
  category: 'crawl',
  weight: 5,
  run: ({ $ }) => {
    const robots = $('meta[name="robots"]').attr('content')?.toLowerCase() ?? '';
    if (robots.includes('nofollow')) {
      return warn('crawl-meta-nofollow', 'Page has meta nofollow — no link equity will flow through links on this page');
    }
    return pass('crawl-meta-nofollow', 'Link equity not restricted by meta nofollow');
  },
}));
