import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { countWords, visibleText } from '../page.js';

registerRule(defineRule({
  id: 'mobile-viewport-meta',
  name: 'Mobile Viewport Configured',
  description: 'Viewport meta tag must exist with width=device-width for mobile-first indexing',
  category: 'mobile',
  weight: 12,
  run: ({ $ }) => {
    const content = $('meta[name="viewport"]').attr('content') ?? '';
    if (!content) return fail('mobile-viewport-meta', 'Viewport meta tag missing — Google uses mobile-first indexing');
    if (!content.includes('width=device-width')) return warn('mobile-viewport-meta', 'Viewport missing width=device-width');
    if (content.includes('user-scalable=no') || content.includes('maximum-scale=1')) {
      return warn('mobile-viewport-meta', 'Viewport disables pinch-to-zoom — accessibility and ranking concern');
    }
    return pass('mobile-viewport-meta', `Viewport: ${content}`);
  },
}));

registerRule(defineRule({
  id: 'mobile-font-size',
  name: 'Base Font Size',
  description: 'Base font size should be at least 14px for readability on mobile',
  category: 'mobile',
  weight: 5,
  run: ({ html }) => {
    const smallFont = /font-size:\s*([1-9]|1[0-3])px/i.test(html);
    if (smallFont) return warn('mobile-font-size', 'Small font sizes detected (< 14px) — may be unreadable on mobile');
    return pass('mobile-font-size', 'No obviously small font sizes detected');
  },
}));

registerRule(defineRule({
  id: 'mobile-content-width',
  name: 'Content Does Not Use Fixed Width',
  description: 'Fixed pixel widths prevent responsive layouts',
  category: 'mobile',
  weight: 7,
  run: ({ $ }) => {
    const fixedWidth = $('body, main, [role="main"]').filter((_, el) => {
      const style = $(el).attr('style') ?? '';
      return /width:\s*\d{4,}px/.test(style);
    }).length;
    if (fixedWidth > 0) return warn('mobile-content-width', 'Fixed large pixel width found on main content area — use max-width or percentages');
    return pass('mobile-content-width', 'No problematic fixed widths detected');
  },
}));

registerRule(defineRule({
  id: 'mobile-tap-targets',
  name: 'Tap Target Spacing',
  description: 'Links and buttons should not be too densely packed',
  category: 'mobile',
  weight: 4,
  run: ({ $ }) => {
    const totalLinks = $('a, button').length;
    const textContent = countWords(visibleText($));
    if (totalLinks > 0 && textContent > 0) {
      const density = totalLinks / (textContent / 100);
      if (density > 20) return warn('mobile-tap-targets', `High link/button density (${Math.round(density)} per 100 words) — tap targets may be too close on mobile`);
    }
    return pass('mobile-tap-targets', 'Tap target density appears acceptable');
  },
}));

registerRule(defineRule({
  id: 'mobile-responsive-images',
  name: 'Responsive Image Handling',
  description: 'Images should scale with their container on mobile',
  category: 'mobile',
  weight: 4,
  run: ({ $ }) => {
    const fixedImages = $('img').filter((_, el) => {
      const style = $(el).attr('style') ?? '';
      // A large width attribute is fine: it is the image's own size, and CSS scales it.
      return /(?:^|[;\s])(?:min-)?width:\s*\d{4,}px/.test(style) && !/max-width/.test(style);
    }).length;
    if (fixedImages > 0) return warn('mobile-responsive-images', `${fixedImages} image${fixedImages > 1 ? 's' : ''} with very large fixed width — add max-width: 100%`);
    return pass('mobile-responsive-images', 'No oversized fixed-width images detected');
  },
}));
