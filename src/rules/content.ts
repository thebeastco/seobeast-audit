import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { countWords, hasPublishedDate, hasUpdatedDate, isArticle, isArticleUrl, isHomepage, isHubUrl, sameSite, pageTitles, topicWords, visibleText } from '../page.js';

registerRule(defineRule({
  id: 'content-word-count',
  name: 'Word Count',
  description: 'Pages should have sufficient content to provide value',
  category: 'content',
  weight: 10,
  run: ({ $ }) => {
    const words = countWords(visibleText($, 'main, [role="main"]') || visibleText($));
    if (words < 100) return fail('content-word-count', `Only ${words} words — page is likely too thin to rank`, { words });
    if (words < 300) return warn('content-word-count', `${words} words — thin content for most topics (aim for 600+)`, { words });
    return pass('content-word-count', `${words} words`, { words });
  },
}));

registerRule(defineRule({
  id: 'content-heading-usage',
  name: 'Heading Tag Usage',
  description: 'Content should use heading tags to organize information',
  category: 'content',
  weight: 7,
  run: ({ $ }) => {
    const h2 = $('h2').length;
    const h3 = $('h3').length;
    const wordCount = countWords(visibleText($));
    if (wordCount > 500 && h2 === 0) return fail('content-heading-usage', 'No H2 tags on a long page — add subheadings to improve structure');
    if (wordCount > 1000 && h2 < 2) return warn('content-heading-usage', 'Long page with few H2 subheadings — structure helps both readers and crawlers');
    return pass('content-heading-usage', `${h2} H2 + ${h3} H3 tags`);
  },
}));

registerRule(defineRule({
  id: 'content-keyword-in-title',
  name: 'Primary Topic in Title',
  description: 'Title should reflect the primary topic covered on the page',
  category: 'content',
  weight: 8,
  run: ({ $ }) => {
    const title = pageTitles($).first().text().trim();
    const h1 = $('h1').first().text().trim();
    if (!title) return warn('content-keyword-in-title', 'No title to analyze');
    if (!h1) return warn('content-keyword-in-title', 'No H1 to compare against title');
    const titleWords = new Set(topicWords(title));
    const h1Words = topicWords(h1);
    const matches = h1Words.filter((w) => titleWords.has(w));
    if (matches.length === 0) return warn('content-keyword-in-title', 'Title and H1 have no keyword overlap — may signal topic mismatch');
    return pass('content-keyword-in-title', `Title and H1 share ${matches.length} keyword${matches.length > 1 ? 's' : ''}`);
  },
}));

registerRule(defineRule({
  id: 'content-duplicate-title-meta',
  name: 'Title and Description Not Duplicate',
  description: 'Title and meta description should be distinct',
  category: 'content',
  weight: 5,
  run: ({ $ }) => {
    const title = pageTitles($).first().text().trim().toLowerCase();
    const desc = $('meta[name="description"]').attr('content')?.trim().toLowerCase() ?? '';
    if (!title || !desc) return warn('content-duplicate-title-meta', 'Cannot check — title or description missing');
    if (title === desc) return fail('content-duplicate-title-meta', 'Title and meta description are identical — use distinct copy');
    return pass('content-duplicate-title-meta', 'Title and description are distinct');
  },
}));

registerRule(defineRule({
  id: 'content-thin-page',
  name: 'No Thin Content',
  description: 'Pages with minimal unique content risk being excluded from index',
  category: 'content',
  weight: 9,
  run: ({ $ }) => {
    const paragraphs = $('p').map((_, el) => $(el).text().trim()).get() as string[];
    const substantial = paragraphs.filter((p) => p.split(/\s+/).length >= 20).length;
    if (substantial === 0) return fail('content-thin-page', 'No substantial paragraphs found (≥20 words) — thin content risk');
    if (substantial < 3) return warn('content-thin-page', `Only ${substantial} substantial paragraph${substantial > 1 ? 's' : ''} — content may be too sparse`);
    return pass('content-thin-page', `${substantial} substantial paragraphs`);
  },
}));

registerRule(defineRule({
  id: 'content-freshness-signals',
  name: 'Content Freshness Signals',
  description: 'Publication or update dates improve freshness scoring',
  category: 'content',
  weight: 4,
  run: ({ $, url }) => {
    if (hasPublishedDate($) || hasUpdatedDate($)) return pass('content-freshness-signals', 'Date found');
    if (!isArticle({ $, url })) return pass('content-freshness-signals', 'Not an article — no date needed');
    return warn('content-freshness-signals', 'No visible publication date — add for freshness signals');
  },
}));

registerRule(defineRule({
  id: 'content-paragraph-count',
  name: 'Paragraph Structure',
  description: 'Content should be organized into multiple readable paragraphs',
  category: 'content',
  weight: 3,
  run: ({ $ }) => {
    const count = $('p').length;
    if (count === 0) return warn('content-paragraph-count', 'No <p> tags found — content structure unclear');
    if (count < 3) return warn('content-paragraph-count', `Only ${count} paragraph${count > 1 ? 's' : ''} — consider breaking content into more sections`);
    return pass('content-paragraph-count', `${count} paragraphs`);
  },
}));

registerRule(defineRule({
  id: 'content-keyword-in-description',
  name: 'Topic Keywords in Meta Description',
  description: 'Meta description should reflect the page topic',
  category: 'content',
  weight: 4,
  run: ({ $ }) => {
    const desc = $('meta[name="description"]').attr('content')?.trim() ?? '';
    const h1 = $('h1').first().text().trim();
    if (!desc || !h1) return warn('content-keyword-in-description', 'Cannot check — missing description or H1');
    const h1Words = new Set(topicWords(h1));
    const descWords = topicWords(desc);
    const overlap = descWords.some((w) => h1Words.has(w));
    if (!overlap) return warn('content-keyword-in-description', 'Meta description shares no keywords with H1 — ensure topic alignment');
    return pass('content-keyword-in-description', 'Description keywords align with H1');
  },
}));

registerRule(defineRule({
  id: 'content-blog-presence',
  name: 'Content Hub / Blog Presence',
  description: 'Sites with a blog or content hub signal content investment to search engines and AI models',
  category: 'content',
  weight: 10,
  run: ({ links, url, sitemapUrls }) => {
    const textPattern = /^(blog|articles?|guides?|resources?|news|insights?|tutorials?|case studies|learn|academy|library)$/i;
    const isHub = (href: string) => {
      if (sameSite(href, url)) return isHubUrl(href);
      // blog.example.com, or the same name on another ending such as blog.example.org
      const brand = new URL(url).hostname.replace(/^www\./, '').split('.')[0];
      return new RegExp(`^https?://blog\\.${brand}\\.`, 'i').test(href);
    };
    if (isHubUrl(url) || links.some((l) => isHub(l.href) || textPattern.test(l.text.trim()))) {
      return pass('content-blog-presence', 'Content hub or blog linked from page');
    }
    if (sitemapUrls?.some(isHub)) return pass('content-blog-presence', 'Content hub or blog listed in the sitemap');
    return fail('content-blog-presence', 'No blog or content hub detected — content marketing is a primary driver of organic traffic and AI citations');
  },
}));

registerRule(defineRule({
  id: 'content-featured-articles',
  name: 'Articles Featured on Homepage',
  description: 'Featuring specific articles on your homepage signals content investment and improves internal linking',
  category: 'content',
  weight: 15,
  run: ({ links, url }) => {
    if (!isHomepage(url)) return pass('content-featured-articles', 'Only checked on the homepage');
    const articles = new Set(links.filter((l) => l.isInternal && isArticleUrl(l.href)).map((l) => l.href.split(/[?#]/)[0]));
    if (articles.size === 0) {
      return fail('content-featured-articles', 'No individual articles or guides linked — feature content on this page to signal depth to search engines');
    }
    if (articles.size < 3) {
      return warn('content-featured-articles', `${articles.size} article${articles.size > 1 ? 's' : ''} linked — feature at least 3 to show content depth`);
    }
    return pass('content-featured-articles', `${articles.size} articles/guides featured`);
  },
}));
