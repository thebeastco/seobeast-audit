import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { isHomepage } from '../page.js';

registerRule(defineRule({
  id: 'url-length',
  name: 'URL Length',
  description: 'URLs should be concise — under 100 characters is ideal',
  category: 'url',
  weight: 6,
  run: ({ url }) => {
    const len = url.length;
    if (len > 200) return fail('url-length', `URL is ${len} chars — extremely long URLs can be truncated in SERPs`, { length: len });
    if (len > 100) return warn('url-length', `URL is ${len} chars — shorter is better for SERPs and sharing`, { length: len });
    return pass('url-length', `URL length: ${len} chars`);
  },
}));

registerRule(defineRule({
  id: 'url-special-chars',
  name: 'No Problematic URL Characters',
  description: 'URLs should use hyphens, not underscores or encoded characters',
  category: 'url',
  weight: 5,
  run: ({ url }) => {
    try {
      const pathname = new URL(url).pathname;
      if (pathname.includes('_')) return warn('url-special-chars', 'URL contains underscores — use hyphens instead (Google treats underscores as word joiners)');
      if (/%[0-9a-f]{2}/i.test(pathname)) return warn('url-special-chars', 'URL contains percent-encoded characters — use clean ASCII slugs');
      if (/[A-Z]/.test(pathname)) return warn('url-special-chars', 'URL contains uppercase letters — use lowercase for consistency');
      return pass('url-special-chars', 'URL uses clean characters');
    } catch {
      return warn('url-special-chars', 'Could not parse URL for character analysis');
    }
  },
}));

registerRule(defineRule({
  id: 'url-descriptive',
  name: 'URL Contains Descriptive Keywords',
  description: 'URL slug should describe the page content',
  category: 'url',
  weight: 6,
  run: ({ url }) => {
    try {
      const pathname = new URL(url).pathname;
      if (isHomepage(url)) return pass('url-descriptive', 'Homepage — no slug required');
      const hasId = /\/\d{5,}(?:\/|$)/.test(pathname);
      const hasGuid = /\/[0-9a-f]{8}-[0-9a-f]{4}/i.test(pathname);
      if (hasId || hasGuid) return warn('url-descriptive', 'URL uses numeric ID or GUID instead of descriptive slug');
      const segments = pathname.split('/').filter(Boolean);
      const lastSegment = segments[segments.length - 1] ?? '';
      if (lastSegment.length < 3) return warn('url-descriptive', `URL slug "${lastSegment}" is very short — use a descriptive keyword slug`);
      return pass('url-descriptive', `URL slug: ${lastSegment}`);
    } catch {
      return warn('url-descriptive', 'Could not parse URL slug');
    }
  },
}));

registerRule(defineRule({
  id: 'url-params-minimal',
  name: 'Minimal URL Parameters',
  description: 'Excessive query parameters create duplicate content and crawl waste',
  category: 'url',
  weight: 4,
  run: ({ url }) => {
    try {
      const params = new URL(url).searchParams;
      const count = Array.from(params.keys()).length;
      if (count > 5) return warn('url-params-minimal', `${count} URL parameters — excessive params risk duplicate content`);
      if (count > 0) return pass('url-params-minimal', `${count} URL parameter${count > 1 ? 's' : ''}`);
      return pass('url-params-minimal', 'No URL parameters');
    } catch {
      return warn('url-params-minimal', 'Could not parse URL parameters');
    }
  },
}));

registerRule(defineRule({
  id: 'url-lowercase',
  name: 'URL is Lowercase',
  description: 'Uppercase URLs create duplicate content with their lowercase variants',
  category: 'url',
  weight: 4,
  run: ({ url }) => {
    try {
      const pathname = new URL(url).pathname;
      if (pathname !== pathname.toLowerCase()) {
        return fail('url-lowercase', `URL contains uppercase: ${pathname} — redirect to lowercase version`);
      }
      return pass('url-lowercase', 'URL is lowercase');
    } catch {
      return warn('url-lowercase', 'Could not parse URL for case analysis');
    }
  },
}));
