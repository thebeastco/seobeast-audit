import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

const TITLE_MIN = 40;
const TITLE_MAX = 65;
const DESC_MIN = 110;
const DESC_MAX = 160;

registerRule(defineRule({
  id: 'core-title-present',
  name: 'Title Tag Present',
  description: 'Checks that a <title> tag exists in the document head',
  category: 'core',
  weight: 10,
  run: ({ $ }) => {
    const el = $('title').first();
    if (!el.length) return fail('core-title-present', 'No <title> tag found');
    if (!el.text().trim()) return fail('core-title-present', 'Title tag is empty');
    return pass('core-title-present', 'Title tag present', { title: el.text().trim() });
  },
}));

registerRule(defineRule({
  id: 'core-title-length',
  name: 'Title Tag Length',
  description: `Title should be ${TITLE_MIN}–${TITLE_MAX} characters`,
  category: 'core',
  weight: 8,
  run: ({ $ }) => {
    const title = $('title').first().text().trim();
    if (!title) return fail('core-title-length', 'No title to measure');
    if (title.length < TITLE_MIN) return warn('core-title-length', `Title too short: ${title.length} chars (min ${TITLE_MIN})`, { length: title.length });
    if (title.length > TITLE_MAX) return warn('core-title-length', `Title too long: ${title.length} chars (max ${TITLE_MAX}) — may be truncated in SERPs`, { length: title.length });
    return pass('core-title-length', `Title length optimal: ${title.length} chars`, { length: title.length });
  },
}));

registerRule(defineRule({
  id: 'core-title-keyword-in-h1',
  name: 'Title and H1 Content Overlap',
  description: 'Title and H1 should share meaningful keywords',
  category: 'core',
  weight: 5,
  run: ({ $ }) => {
    const title = $('title').first().text().trim().toLowerCase();
    const h1 = $('h1').first().text().trim().toLowerCase();
    if (!title || !h1) return warn('core-title-keyword-in-h1', 'Cannot check overlap — title or H1 missing');
    const titleWords = new Set(title.split(/\s+/).filter((w) => w.length > 3));
    const overlap = h1.split(/\s+/).some((w) => titleWords.has(w));
    if (!overlap) return warn('core-title-keyword-in-h1', 'Title and H1 share no common keywords — potential mismatch');
    return pass('core-title-keyword-in-h1', 'Title and H1 share keywords');
  },
}));

registerRule(defineRule({
  id: 'core-description-present',
  name: 'Meta Description Present',
  description: 'Checks for a meta description tag',
  category: 'core',
  weight: 8,
  run: ({ $ }) => {
    const desc = $('meta[name="description"]').attr('content')?.trim();
    if (!desc) return fail('core-description-present', 'Meta description missing — SERP snippet will be auto-generated');
    return pass('core-description-present', 'Meta description present', { description: desc });
  },
}));

registerRule(defineRule({
  id: 'core-description-length',
  name: 'Meta Description Length',
  description: `Description should be ${DESC_MIN}–${DESC_MAX} characters`,
  category: 'core',
  weight: 6,
  run: ({ $ }) => {
    const desc = $('meta[name="description"]').attr('content')?.trim();
    if (!desc) return fail('core-description-length', 'No description to measure');
    if (desc.length < DESC_MIN) return warn('core-description-length', `Description too short: ${desc.length} chars (min ${DESC_MIN})`, { length: desc.length });
    if (desc.length > DESC_MAX) return warn('core-description-length', `Description too long: ${desc.length} chars (max ${DESC_MAX}) — will be truncated`, { length: desc.length });
    return pass('core-description-length', `Description length optimal: ${desc.length} chars`, { length: desc.length });
  },
}));

registerRule(defineRule({
  id: 'core-description-unique',
  name: 'Description Differs from Title',
  description: 'Meta description should not duplicate the title',
  category: 'core',
  weight: 4,
  run: ({ $ }) => {
    const title = $('title').first().text().trim().toLowerCase();
    const desc = $('meta[name="description"]').attr('content')?.trim().toLowerCase();
    if (!title || !desc) return warn('core-description-unique', 'Cannot check — title or description missing');
    if (title === desc) return fail('core-description-unique', 'Description is identical to title');
    if (desc.startsWith(title)) return warn('core-description-unique', 'Description begins with title text — add unique value');
    return pass('core-description-unique', 'Title and description are distinct');
  },
}));

registerRule(defineRule({
  id: 'core-h1-present',
  name: 'H1 Tag Present',
  description: 'Page should have exactly one H1 heading',
  category: 'core',
  weight: 9,
  run: ({ $ }) => {
    const h1s = $('h1');
    if (h1s.length === 0) return fail('core-h1-present', 'No H1 tag found — primary topic is unclear to search engines');
    return pass('core-h1-present', 'H1 tag present', { h1: h1s.first().text().trim() });
  },
}));

registerRule(defineRule({
  id: 'core-h1-single',
  name: 'Single H1 Tag',
  description: 'Page should have only one H1 tag',
  category: 'core',
  weight: 6,
  run: ({ $ }) => {
    const count = $('h1').length;
    if (count === 0) return warn('core-h1-single', 'No H1 found');
    if (count > 1) return warn('core-h1-single', `${count} H1 tags found — only one recommended per page`, { count });
    return pass('core-h1-single', 'Single H1 tag');
  },
}));

registerRule(defineRule({
  id: 'core-h1-content',
  name: 'H1 Not Empty',
  description: 'H1 tag should contain descriptive text',
  category: 'core',
  weight: 5,
  run: ({ $ }) => {
    const h1 = $('h1').first();
    if (!h1.length) return fail('core-h1-content', 'No H1 found');
    const text = h1.text().trim();
    if (!text) return fail('core-h1-content', 'H1 tag is empty');
    if (text.length < 10) return warn('core-h1-content', `H1 is very short: "${text}"`);
    return pass('core-h1-content', `H1: "${text.slice(0, 60)}"`);
  },
}));

registerRule(defineRule({
  id: 'core-h2-present',
  name: 'H2 Tags Present',
  description: 'Page should use H2 headings to organize content',
  category: 'core',
  weight: 3,
  run: ({ $ }) => {
    const count = $('h2').length;
    if (count === 0) return warn('core-h2-present', 'No H2 tags — content structure may be unclear');
    return pass('core-h2-present', `${count} H2 tag${count > 1 ? 's' : ''} present`, { count });
  },
}));

registerRule(defineRule({
  id: 'core-canonical-present',
  name: 'Canonical Tag Present',
  description: 'Page should have a canonical link element',
  category: 'core',
  weight: 7,
  run: ({ $ }) => {
    const canonical = $('link[rel="canonical"]').attr('href');
    if (!canonical) return warn('core-canonical-present', 'No canonical tag — duplicate content risk');
    return pass('core-canonical-present', 'Canonical tag present', { canonical });
  },
}));

registerRule(defineRule({
  id: 'core-canonical-valid',
  name: 'Canonical URL Valid',
  description: 'Canonical should be an absolute, valid URL',
  category: 'core',
  weight: 5,
  run: ({ $ }) => {
    const canonical = $('link[rel="canonical"]').attr('href');
    if (!canonical) return warn('core-canonical-valid', 'No canonical to validate');
    try {
      const u = new URL(canonical);
      if (!['http:', 'https:'].includes(u.protocol)) return fail('core-canonical-valid', `Canonical uses unexpected protocol: ${u.protocol}`);
      return pass('core-canonical-valid', 'Canonical is a valid absolute URL', { canonical });
    } catch {
      return fail('core-canonical-valid', `Canonical is not a valid URL: "${canonical}"`);
    }
  },
}));

registerRule(defineRule({
  id: 'core-viewport-present',
  name: 'Viewport Meta Tag',
  description: 'Viewport meta tag required for mobile rendering',
  category: 'core',
  weight: 7,
  run: ({ $ }) => {
    const content = $('meta[name="viewport"]').attr('content');
    if (!content) return fail('core-viewport-present', 'Viewport meta tag missing — page will not render correctly on mobile');
    if (!content.includes('width=device-width')) return warn('core-viewport-present', 'Viewport missing width=device-width', { content });
    return pass('core-viewport-present', 'Viewport configured', { content });
  },
}));

registerRule(defineRule({
  id: 'core-favicon-present',
  name: 'Favicon Present',
  description: 'Site should have a favicon linked',
  category: 'core',
  weight: 2,
  run: ({ $ }) => {
    const rel = $('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    if (rel.length === 0) return warn('core-favicon-present', 'No favicon linked in <head>');
    return pass('core-favicon-present', 'Favicon linked');
  },
}));

registerRule(defineRule({
  id: 'core-robots-meta',
  name: 'No Accidental Noindex',
  description: 'Meta robots should not block indexing unintentionally',
  category: 'core',
  weight: 8,
  run: ({ $ }) => {
    const content = $('meta[name="robots"]').attr('content')?.toLowerCase() ?? '';
    if (content.includes('noindex')) {
      return fail('core-robots-meta', 'Page has meta robots noindex — not indexable by search engines', { content });
    }
    return pass('core-robots-meta', content ? `Meta robots: ${content}` : 'No restrictive meta robots found');
  },
}));
