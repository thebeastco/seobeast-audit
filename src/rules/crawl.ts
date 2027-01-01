import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { isAllowedByRobots } from '../robots.js';
import { robotsDirectives, sameSite } from '../page.js';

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
  name: 'robots.txt Lets Google In',
  description: 'robots.txt should not stop Google from crawling the page',
  category: 'crawl',
  weight: 15,
  run: ({ robotsTxtContent, url }) => {
    if (!robotsTxtContent) return warn('crawl-robots-not-blocking-all', 'robots.txt unavailable');
    const path = (() => { try { const u = new URL(url); return u.pathname + u.search; } catch { return '/'; } })();
    if (isAllowedByRobots(robotsTxtContent, 'Googlebot', path)) {
      return pass('crawl-robots-not-blocking-all', 'robots.txt lets Google crawl this page');
    }
    return fail('crawl-robots-not-blocking-all', isAllowedByRobots(robotsTxtContent, 'Googlebot', '/')
      ? 'robots.txt blocks Google from this page'
      : 'robots.txt blocks Google from the site with "Disallow: /" — site is not indexable');
  },
}));

registerRule(defineRule({
  id: 'crawl-robots-not-blocking-assets',
  name: 'robots.txt Not Blocking CSS/JS',
  description: 'robots.txt should not block CSS or JS files needed for rendering',
  category: 'crawl',
  weight: 8,
  run: ({ robotsTxtContent, $, url }) => {
    if (!robotsTxtContent) return warn('crawl-robots-not-blocking-assets', 'robots.txt unavailable');
    const blocked = new Set<string>();
    $('link[rel~="stylesheet"][href], script[src]').each((_, el) => {
      try {
        const asset = new URL($(el).attr('href') ?? $(el).attr('src') ?? '', url);
        if (!sameSite(asset.href, url) || asset.pathname.startsWith('/cdn-cgi/')) return;
        if (!isAllowedByRobots(robotsTxtContent, 'Googlebot', asset.pathname + asset.search)) blocked.add(asset.pathname);
      } catch { /* not a URL */ }
    });
    if (blocked.size > 0) {
      return fail('crawl-robots-not-blocking-assets', `robots.txt blocks ${blocked.size} CSS/JS file${blocked.size > 1 ? 's' : ''} this page uses — Googlebot cannot render the page correctly`, { blocked: [...blocked] });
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
  description: 'A noindex meta tag or X-Robots-Tag header keeps the page out of search results',
  category: 'crawl',
  weight: 12,
  run: ({ $, headers }) => {
    if (robotsDirectives({ $, headers }).has('noindex')) {
      return fail('crawl-meta-noindex', 'Page is set to noindex — excluded from search results');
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
  run: ({ $, headers }) => {
    if (robotsDirectives({ $, headers }).has('nofollow')) {
      return warn('crawl-meta-nofollow', 'Page is set to nofollow — no link equity will flow through links on this page');
    }
    return pass('crawl-meta-nofollow', 'Link equity not restricted by nofollow');
  },
}));
