import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'technical-lang-attribute',
  name: 'HTML lang Attribute',
  description: 'The <html> element must have a lang attribute',
  category: 'technical',
  weight: 8,
  run: ({ $ }) => {
    const lang = $('html').attr('lang');
    if (!lang) return fail('technical-lang-attribute', 'No lang attribute on <html> — screen readers and search engines cannot determine content language');
    if (lang.length < 2) return warn('technical-lang-attribute', `lang="${lang}" appears invalid — use BCP 47 format (e.g., "en", "en-US")`);
    return pass('technical-lang-attribute', `lang="${lang}"`);
  },
}));

registerRule(defineRule({
  id: 'technical-charset',
  name: 'Charset Declared',
  description: 'Character encoding must be declared to prevent mojibake',
  category: 'technical',
  weight: 7,
  run: ({ $ }) => {
    const charset = $('meta[charset]').attr('charset') ?? $('meta[http-equiv="Content-Type"]').attr('content');
    if (!charset) return fail('technical-charset', 'No charset declaration found — add <meta charset="utf-8">');
    if (!charset.toLowerCase().replace('-', '').includes('utf8')) {
      return warn('technical-charset', `Charset "${charset}" — UTF-8 is strongly recommended`);
    }
    return pass('technical-charset', `Charset: ${charset}`);
  },
}));

registerRule(defineRule({
  id: 'technical-doctype',
  name: 'HTML5 Doctype',
  description: '<!DOCTYPE html> triggers standards mode in all browsers',
  category: 'technical',
  weight: 5,
  run: ({ html }) => {
    const hasDoctype = /^\s*<!doctype\s+html\s*>/i.test(html.trim());
    if (!hasDoctype) return fail('technical-doctype', 'HTML5 doctype missing — add <!DOCTYPE html> as the first line');
    return pass('technical-doctype', 'HTML5 doctype present');
  },
}));

registerRule(defineRule({
  id: 'technical-heading-hierarchy',
  name: 'Heading Hierarchy',
  description: 'Headings should not skip levels (e.g., H1 → H3 skips H2)',
  category: 'technical',
  weight: 6,
  run: ({ $ }) => {
    const headings: number[] = [];
    $('h1, h2, h3, h4, h5, h6').each((_, el) => {
      headings.push(parseInt(el.tagName.slice(1)));
    });
    let skipped = false;
    for (let i = 1; i < headings.length; i++) {
      if (headings[i] - headings[i - 1] > 1) { skipped = true; break; }
    }
    if (skipped) return warn('technical-heading-hierarchy', 'Heading levels skip — e.g., H1 → H3 — use consecutive heading levels');
    return pass('technical-heading-hierarchy', 'Heading hierarchy is sequential');
  },
}));

registerRule(defineRule({
  id: 'technical-iframe-title',
  name: 'iframes Have title',
  description: 'iframes without a title attribute are inaccessible',
  category: 'technical',
  weight: 3,
  run: ({ $ }) => {
    const iframes = $('iframe');
    if (iframes.length === 0) return pass('technical-iframe-title', 'No iframes found');
    const withoutTitle = iframes.filter((_, el) => !$(el).attr('title')).length;
    if (withoutTitle > 0) return warn('technical-iframe-title', `${withoutTitle}/${iframes.length} iframe${withoutTitle > 1 ? 's' : ''} missing title attribute`);
    return pass('technical-iframe-title', 'All iframes have title attributes');
  },
}));

registerRule(defineRule({
  id: 'technical-canonical-matches-url',
  name: 'Canonical Matches Page URL',
  description: 'Canonical URL should match the current page URL unless intentionally different',
  category: 'technical',
  weight: 7,
  run: ({ $, url }) => {
    const canonical = $('link[rel="canonical"]').attr('href')?.trim();
    if (!canonical) return warn('technical-canonical-matches-url', 'No canonical to compare');
    try {
      const canonicalUrl = new URL(canonical);
      const pageUrl = new URL(url);
      if (canonicalUrl.origin !== pageUrl.origin) {
        return warn('technical-canonical-matches-url', `Canonical points to different origin: ${canonicalUrl.origin} vs ${pageUrl.origin}`);
      }
    } catch { /* ignore */ }
    return pass('technical-canonical-matches-url', 'Canonical origin matches page URL');
  },
}));

registerRule(defineRule({
  id: 'technical-url-in-canonical',
  name: 'URL Protocol in Canonical',
  description: 'Canonical should use HTTPS, not HTTP',
  category: 'technical',
  weight: 5,
  run: ({ $ }) => {
    const canonical = $('link[rel="canonical"]').attr('href')?.trim();
    if (!canonical) return warn('technical-url-in-canonical', 'No canonical tag');
    if (canonical.startsWith('http://')) return fail('technical-url-in-canonical', 'Canonical uses HTTP — change to HTTPS');
    return pass('technical-url-in-canonical', 'Canonical uses HTTPS');
  },
}));

registerRule(defineRule({
  id: 'technical-noarchive',
  name: 'No Unintentional noarchive',
  description: 'noarchive prevents Google from showing cached version',
  category: 'technical',
  weight: 3,
  run: ({ $ }) => {
    const robots = $('meta[name="robots"]').attr('content')?.toLowerCase() ?? '';
    if (robots.includes('noarchive')) return warn('technical-noarchive', 'meta noarchive set — Google will not show "Cached" link for this page');
    return pass('technical-noarchive', 'No noarchive directive');
  },
}));
