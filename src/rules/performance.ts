import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { sameSite } from '../page.js';

registerRule(defineRule({
  id: 'perf-render-blocking-scripts',
  name: 'Render-Blocking Scripts',
  description: 'Scripts in <head> should use async or defer',
  category: 'performance',
  weight: 12,
  run: ({ $ }) => {
    const blocking: string[] = [];
    $('head script[src]').each((_, el) => {
      const $el = $(el);
      if (!$el.attr('async') && !$el.attr('defer') && !$el.attr('type')?.includes('module')) {
        blocking.push($el.attr('src') ?? '');
      }
    });
    if (blocking.length === 0) return pass('perf-render-blocking-scripts', 'No render-blocking scripts in <head>');
    if (blocking.length <= 2) return warn('perf-render-blocking-scripts', `${blocking.length} render-blocking script${blocking.length > 1 ? 's' : ''} in <head> — add async or defer`, { scripts: blocking });
    return fail('perf-render-blocking-scripts', `${blocking.length} render-blocking scripts in <head> — LCP will be delayed`, { scripts: blocking });
  },
}));

registerRule(defineRule({
  id: 'perf-render-blocking-styles',
  name: 'Render-Blocking Stylesheets',
  description: 'Non-critical CSS should be deferred',
  category: 'performance',
  weight: 8,
  run: ({ $ }) => {
    const stylesheets: string[] = [];
    $('head link[rel="stylesheet"]').each((_, el) => {
      const href = $(el).attr('href') ?? '';
      const media = $(el).attr('media');
      if (!media || media === 'all' || media === 'screen') {
        stylesheets.push(href);
      }
    });
    if (stylesheets.length > 4) {
      return warn('perf-render-blocking-styles', `${stylesheets.length} render-blocking stylesheets — consider critical CSS inlining`);
    }
    return pass('perf-render-blocking-styles', `${stylesheets.length} stylesheet${stylesheets.length !== 1 ? 's' : ''} (acceptable)`);
  },
}));

registerRule(defineRule({
  id: 'perf-resource-hints',
  name: 'Resource Hints Present',
  description: 'preconnect and dns-prefetch speed up third-party requests',
  category: 'performance',
  weight: 5,
  run: ({ $, url }) => {
    const hints = $('link[rel~="preconnect"], link[rel~="dns-prefetch"]').length;
    if (hints > 0) return pass('perf-resource-hints', `${hints} preconnect/dns-prefetch hint${hints > 1 ? 's' : ''}`);
    const thirdParty = new Set<string>();
    $('link[rel~="stylesheet"][href], script[src], img[src], iframe[src]').each((_, el) => {
      try {
        const u = new URL($(el).attr('href') ?? $(el).attr('src') ?? '', url);
        if (/^https?:$/.test(u.protocol) && !sameSite(u.href, url)) thirdParty.add(u.host);
      } catch { /* not a URL */ }
    });
    if (thirdParty.size === 0) return pass('perf-resource-hints', 'No third-party resources, so no hints needed');
    return warn('perf-resource-hints', `No preconnect or dns-prefetch hints for ${[...thirdParty].slice(0, 3).join(', ')} — third-party resources may delay rendering`);
  },
}));

registerRule(defineRule({
  id: 'perf-lazy-load-images',
  name: 'Image Lazy Loading',
  description: 'Images below the fold should use loading="lazy"',
  category: 'performance',
  weight: 8,
  run: ({ images }) => {
    if (images.length === 0) return pass('perf-lazy-load-images', 'No images found');
    const withoutLazy = images.filter((img) => !img.isLazyLoaded).length;
    const total = images.length;
    if (total <= 2) return pass('perf-lazy-load-images', 'Few images — lazy loading optional');
    if (withoutLazy / total > 0.6) return warn('perf-lazy-load-images', `${withoutLazy}/${total} images lack loading="lazy"`, { withoutLazy, total });
    return pass('perf-lazy-load-images', `${total - withoutLazy}/${total} images use lazy loading`);
  },
}));

registerRule(defineRule({
  id: 'perf-image-dimensions',
  name: 'Image Dimensions Specified',
  description: 'Images should have width and height to prevent layout shift (CLS)',
  category: 'performance',
  weight: 9,
  run: ({ images }) => {
    if (images.length === 0) return pass('perf-image-dimensions', 'No images found');
    const missing = images.filter((img) => !img.width || !img.height).length;
    if (missing === 0) return pass('perf-image-dimensions', 'All images have explicit dimensions');
    if (missing / images.length > 0.5) return fail('perf-image-dimensions', `${missing}/${images.length} images missing width/height — causes Cumulative Layout Shift (CLS)`, { missing });
    return warn('perf-image-dimensions', `${missing}/${images.length} images missing dimensions`, { missing });
  },
}));

registerRule(defineRule({
  id: 'perf-excessive-dom',
  name: 'DOM Size',
  description: 'Excessive DOM nodes slow rendering',
  category: 'performance',
  weight: 6,
  run: ({ $ }) => {
    const count = $('*').length;
    if (count > 1500) return fail('perf-excessive-dom', `DOM has ${count} nodes — Lighthouse warns above 1500`, { count });
    if (count > 800) return warn('perf-excessive-dom', `DOM has ${count} nodes — consider simplifying`, { count });
    return pass('perf-excessive-dom', `DOM size: ${count} nodes`);
  },
}));

registerRule(defineRule({
  id: 'perf-gzip-hint',
  name: 'Text Compression',
  description: 'HTML should be served with gzip or brotli compression',
  category: 'performance',
  weight: 7,
  run: ({ headers }) => {
    const encoding = headers['content-encoding']?.toLowerCase();
    if (!encoding) return warn('perf-gzip-hint', 'Content-Encoding header missing — gzip/brotli compression may not be enabled');
    if (encoding.includes('br')) return pass('perf-gzip-hint', 'Brotli compression enabled');
    if (encoding.includes('gzip')) return pass('perf-gzip-hint', 'Gzip compression enabled');
    return warn('perf-gzip-hint', `Unexpected Content-Encoding: ${encoding}`);
  },
}));

registerRule(defineRule({
  id: 'perf-cache-headers',
  name: 'Cache-Control Headers',
  description: 'Pages should specify caching behavior',
  category: 'performance',
  weight: 5,
  run: ({ headers }) => {
    const cc = headers['cache-control'];
    if (!cc) return warn('perf-cache-headers', 'Cache-Control header missing — browser caching undefined');
    // no-cache still stores the page and checks for a newer one, which suits HTML.
    if (cc.includes('no-store')) {
      return warn('perf-cache-headers', `Cache-Control: ${cc} — page is never stored by browsers`);
    }
    return pass('perf-cache-headers', `Cache-Control: ${cc}`);
  },
}));

registerRule(defineRule({
  id: 'perf-lcp-preload',
  name: 'LCP Resource Preloaded',
  description: 'Hero images should use fetchpriority="high" or rel="preload"',
  category: 'performance',
  weight: 8,
  run: ({ $ }) => {
    const preloadLinks = $('link[rel~="preload"][as="image"]').length;
    const priorityImages = $('img[fetchpriority="high"]').length;
    if (preloadLinks + priorityImages > 0) {
      return pass('perf-lcp-preload', `LCP resource hint found (${preloadLinks} preload, ${priorityImages} fetchpriority=high)`);
    }
    // Icons, logos and lazy images are not the largest thing on the first screen.
    const candidates = $('img').filter((_, el) => {
      const src = ($(el).attr('src') ?? '').toLowerCase();
      const width = parseInt($(el).attr('width') ?? '', 10);
      if ($(el).attr('loading') === 'lazy' || width < 200) return false;
      return !src.startsWith('data:') && !/\.svg(?:$|[?#])/.test(src);
    }).length;
    if (candidates === 0) return pass('perf-lcp-preload', 'No large image on the page, so nothing to preload');
    return warn('perf-lcp-preload', 'No LCP image preload found — add fetchpriority="high" or <link rel="preload"> to hero image');
  },
}));

registerRule(defineRule({
  id: 'perf-inline-css-bloat',
  name: 'Inline CSS Bloat',
  description: 'Excessive inline styles indicate missing stylesheet optimization',
  category: 'performance',
  weight: 4,
  run: ({ $ }) => {
    let totalInlineLength = 0;
    $('[style]').each((_, el) => { totalInlineLength += ($(el).attr('style') ?? '').length; });
    if (totalInlineLength > 5000) return warn('perf-inline-css-bloat', `${totalInlineLength} chars of inline CSS — consider extracting to stylesheet`);
    return pass('perf-inline-css-bloat', `Inline CSS total: ${totalInlineLength} chars`);
  },
}));

registerRule(defineRule({
  id: 'perf-font-display',
  name: 'Font Display Strategy',
  description: '@font-face rules should use font-display: swap to prevent invisible text during load',
  category: 'performance',
  weight: 7,
  run: ({ $ }) => {
    let fontFaceCount = 0;
    let missingSwap = 0;
    $('style').each((_, el) => {
      const css = $(el).text();
      const faces = css.match(/@font-face\s*\{[^}]*\}/gi) ?? [];
      for (const face of faces) {
        fontFaceCount++;
        if (!/font-display\s*:/i.test(face)) missingSwap++;
      }
    });
    if (fontFaceCount === 0) return pass('perf-font-display', 'No inline @font-face rules found');
    if (missingSwap > 0) return warn('perf-font-display', `${missingSwap}/${fontFaceCount} @font-face rules missing font-display: swap — causes invisible text during font load (FOIT)`);
    return pass('perf-font-display', `All ${fontFaceCount} @font-face rules have font-display`);
  },
}));

registerRule(defineRule({
  id: 'perf-google-fonts-async',
  name: 'Google Fonts Loading Strategy',
  description: 'Google Fonts should use display=swap and preconnect to avoid render-blocking',
  category: 'performance',
  weight: 6,
  run: ({ $ }) => {
    const gfLinks = $('link[href*="fonts.googleapis.com"]');
    if (gfLinks.length === 0) return pass('perf-google-fonts-async', 'No Google Fonts detected');
    const preconnect = $('link[rel="preconnect"][href*="fonts.gstatic.com"]').length;
    const hasSwapParam = $('link[href*="fonts.googleapis.com"][href*="display=swap"]').length;
    if (hasSwapParam > 0 && preconnect > 0) return pass('perf-google-fonts-async', 'Google Fonts uses display=swap and preconnect');
    if (hasSwapParam > 0) return warn('perf-google-fonts-async', 'Google Fonts uses display=swap but missing preconnect to fonts.gstatic.com');
    return fail('perf-google-fonts-async', 'Google Fonts loaded without display=swap — causes Flash of Invisible Text (FOIT)');
  },
}));

registerRule(defineRule({
  id: 'perf-external-script-origins',
  name: 'External Script Origins',
  description: 'Too many distinct third-party script origins require multiple TCP connections',
  category: 'performance',
  weight: 6,
  run: ({ $, url }) => {
    const pageOrigin = (() => { try { return new URL(url).origin; } catch { return ''; } })();
    const origins = new Set<string>();
    $('script[src]').each((_, el) => {
      const src = $(el).attr('src') ?? '';
      try { const o = new URL(src, url).origin; if (o !== pageOrigin) origins.add(o); } catch { /* skip */ }
    });
    if (origins.size <= 2) return pass('perf-external-script-origins', `${origins.size} external script origin${origins.size !== 1 ? 's' : ''}`);
    if (origins.size <= 5) return warn('perf-external-script-origins', `${origins.size} external script origins — each requires a separate connection`, { origins: [...origins] });
    return fail('perf-external-script-origins', `${origins.size} external script origins — reduce third-party dependencies`, { origins: [...origins] });
  },
}));

registerRule(defineRule({
  id: 'perf-first-image-not-lazy',
  name: 'Hero Image Not Lazy-Loaded',
  description: 'The first visible image should never have loading="lazy" — it delays LCP',
  category: 'performance',
  weight: 5,
  run: ({ $ }) => {
    const firstImg = $('img').first();
    if (!firstImg.length) return pass('perf-first-image-not-lazy', 'No images found');
    if (firstImg.attr('loading') === 'lazy') {
      return warn('perf-first-image-not-lazy', 'First image has loading="lazy" — hero images should be eager-loaded for best LCP');
    }
    return pass('perf-first-image-not-lazy', 'First image is not lazily loaded');
  },
}));

registerRule(defineRule({
  id: 'perf-font-preload',
  name: 'Web Font Preload Hints',
  description: 'Web fonts should use preload or preconnect to reduce render-blocking',
  category: 'performance',
  weight: 5,
  run: ({ $ }) => {
    const fontPreloads = $('link[rel="preload"][as="font"]').length;
    const fontsPreconnect = $('link[rel="preconnect"][href*="fonts.gstatic.com"], link[rel="preconnect"][href*="fonts.bunny.net"]').length;
    const hasGoogleFonts = $('link[href*="fonts.googleapis.com"]').length > 0;
    const hasFontFace = $('style').text().includes('@font-face');
    if (!hasGoogleFonts && !hasFontFace) return pass('perf-font-preload', 'No web fonts detected');
    if (fontPreloads > 0 || fontsPreconnect > 0) return pass('perf-font-preload', `Font loading optimized (${fontPreloads} preloads, ${fontsPreconnect} preconnects)`);
    return warn('perf-font-preload', 'Web fonts detected without preload hints — add <link rel="preconnect"> for font CDN origins');
  },
}));

registerRule(defineRule({
  id: 'perf-inline-svg-size',
  name: 'Inline SVG Size',
  description: 'Large inline SVGs bloat HTML payload and cannot be cached separately',
  category: 'performance',
  weight: 4,
  run: ({ inlineSvgs }) => {
    if (inlineSvgs.length === 0) return pass('perf-inline-svg-size', 'No inline SVGs');
    const totalBytes = inlineSvgs.reduce((sum, svg) => sum + svg.sizeBytes, 0);
    const kb = Math.round(totalBytes / 1024);
    if (totalBytes > 50_000) return fail('perf-inline-svg-size', `${kb}KB of inline SVG — externalize large SVGs to reduce HTML payload size`);
    if (totalBytes > 20_000) return warn('perf-inline-svg-size', `${kb}KB of inline SVG — consider externalizing`);
    return pass('perf-inline-svg-size', `${kb}KB inline SVG (acceptable)`);
  },
}));

registerRule(defineRule({
  id: 'perf-vary-accept-encoding',
  name: 'Vary: Accept-Encoding Header',
  description: 'Required for CDNs to correctly serve compressed responses to different clients',
  category: 'performance',
  weight: 3,
  run: ({ headers }) => {
    const encoding = headers['content-encoding']?.toLowerCase() ?? '';
    if (!encoding) return warn('perf-vary-accept-encoding', 'No compression detected — Vary header irrelevant without compression');
    const vary = headers['vary']?.toLowerCase() ?? '';
    if (!vary.includes('accept-encoding')) return warn('perf-vary-accept-encoding', 'Vary: Accept-Encoding missing — CDN may serve compressed content to clients that cannot decompress it');
    return pass('perf-vary-accept-encoding', 'Vary: Accept-Encoding present');
  },
}));

registerRule(defineRule({
  id: 'perf-large-inline-scripts',
  name: 'Large Inline Scripts',
  description: 'Inline JavaScript cannot be cached — large inline scripts hurt repeat-visit performance',
  category: 'performance',
  weight: 4,
  run: ({ $ }) => {
    let totalBytes = 0;
    $('script:not([src])').each((_, el) => {
      const content = $(el).text();
      if (content.length > 500) totalBytes += content.length;
    });
    const kb = Math.round(totalBytes / 1024);
    if (totalBytes > 100_000) return fail('perf-large-inline-scripts', `${kb}KB of inline JavaScript — inline JS cannot be cached; move to external files`);
    if (totalBytes > 50_000) return warn('perf-large-inline-scripts', `${kb}KB of inline JavaScript — consider moving to external cacheable files`);
    return pass('perf-large-inline-scripts', `Inline JS: ${kb}KB`);
  },
}));
