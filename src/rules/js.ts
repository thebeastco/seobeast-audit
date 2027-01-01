import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { countWords, visibleText } from '../page.js';

registerRule(defineRule({
  id: 'js-render-blocking',
  name: 'Render-Blocking JavaScript',
  description: 'JavaScript in <head> without async/defer delays page rendering',
  category: 'js',
  weight: 12,
  run: ({ $ }) => {
    const blocking: string[] = [];
    $('head script[src]').each((_, el) => {
      if (!$(el).attr('async') && !$(el).attr('defer') && $(el).attr('type') !== 'module') {
        blocking.push($(el).attr('src') ?? '(inline)');
      }
    });
    if (blocking.length === 0) return pass('js-render-blocking', 'No render-blocking scripts in <head>');
    if (blocking.length > 3) return fail('js-render-blocking', `${blocking.length} render-blocking scripts — add async or defer`, { scripts: blocking });
    return warn('js-render-blocking', `${blocking.length} render-blocking script${blocking.length > 1 ? 's' : ''}`);
  },
}));

registerRule(defineRule({
  id: 'js-csr-detection',
  name: 'Client-Side Rendering Detection',
  description: 'CSR pages may be invisible to crawlers that do not execute JavaScript',
  category: 'js',
  weight: 10,
  run: ({ html, $ }) => {
    const bodyText = countWords(visibleText($));
    const hasAppRoot = html.includes('id="app"') || html.includes('id="root"') || html.includes('id="__next"');
    const hasHydration = html.includes('__NEXT_DATA__') || html.includes('window.__nuxt__') || html.includes('window.__INITIAL_STATE__');
    if (hasAppRoot && bodyText < 100) {
      return warn('js-csr-detection', 'Client-side rendering detected with minimal static content — verify SSR/SSG is enabled for search visibility');
    }
    if (hasHydration) return pass('js-csr-detection', 'Server-side rendering detected (hydration markers present)');
    return pass('js-csr-detection', `Static content sufficient (${bodyText} words)`);
  },
}));

registerRule(defineRule({
  id: 'js-external-count',
  name: 'External Script Count',
  description: 'Excessive third-party scripts add request overhead and slow TTI',
  category: 'js',
  weight: 6,
  run: ({ $, url }) => {
    let origin: string;
    try { origin = new URL(url).origin; } catch { origin = ''; }
    const external = $('script[src]').filter((_, el) => {
      const src = $(el).attr('src') ?? '';
      return src.startsWith('http') && !src.startsWith(origin);
    }).length;
    if (external > 10) return fail('js-external-count', `${external} external scripts — excessive third-party JS slows TTI`);
    if (external > 6) return warn('js-external-count', `${external} external scripts — audit for non-essential trackers`);
    return pass('js-external-count', `${external} external script${external !== 1 ? 's' : ''}`);
  },
}));
