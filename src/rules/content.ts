import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'content-word-count',
  name: 'Word Count',
  description: 'Pages should have sufficient content to provide value',
  category: 'content',
  weight: 10,
  run: ({ $ }) => {
    const text = $('main, article, [role="main"], body').first().text();
    const words = text.trim().split(/\s+/).filter((w) => w.length > 1).length;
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
    const wordCount = $('body').text().trim().split(/\s+/).length;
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
    const title = $('title').first().text().trim();
    const h1 = $('h1').first().text().trim();
    if (!title) return warn('content-keyword-in-title', 'No title to analyze');
    if (!h1) return warn('content-keyword-in-title', 'No H1 to compare against title');
    const titleWords = new Set(title.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
    const h1Words = h1.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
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
    const title = $('title').first().text().trim().toLowerCase();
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
  run: ({ $ }) => {
    const timeEl = $('time[datetime], [itemprop="datePublished"], [itemprop="dateModified"]');
    if (timeEl.length > 0) return pass('content-freshness-signals', 'Date markup present');
    const bodyText = $('body').text().toLowerCase();
    const datePattern = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}\b/i;
    if (datePattern.test(bodyText)) return pass('content-freshness-signals', 'Visible date found in content');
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
    const h1Words = new Set(h1.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
    const descWords = desc.toLowerCase().split(/\s+/);
    const overlap = descWords.some((w) => h1Words.has(w));
    if (!overlap) return warn('content-keyword-in-description', 'Meta description shares no keywords with H1 — ensure topic alignment');
    return pass('content-keyword-in-description', 'Description keywords align with H1');
  },
}));
