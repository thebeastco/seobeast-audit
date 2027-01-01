import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'a11y-img-alt',
  name: 'Images Have Alt Text',
  description: 'All img elements must have an alt attribute',
  category: 'a11y',
  weight: 10,
  run: ({ images }) => {
    if (images.length === 0) return pass('a11y-img-alt', 'No images found');
    const missing = images.filter((img) => !img.hasAlt).length;
    if (missing === 0) return pass('a11y-img-alt', `All ${images.length} images have alt attributes`);
    if (missing / images.length > 0.3) return fail('a11y-img-alt', `${missing}/${images.length} images missing alt — accessibility failure (WCAG 1.1.1)`, { missing });
    return warn('a11y-img-alt', `${missing}/${images.length} images missing alt attribute`);
  },
}));

registerRule(defineRule({
  id: 'a11y-heading-order',
  name: 'Heading Order',
  description: 'Headings must not skip levels for screen reader navigation',
  category: 'a11y',
  weight: 8,
  run: ({ $ }) => {
    const levels: number[] = [];
    $('h1, h2, h3, h4, h5, h6').each((_, el) => { levels.push(parseInt(el.tagName[1])); });
    for (let i = 1; i < levels.length; i++) {
      if (levels[i] - levels[i - 1] > 1) {
        return warn('a11y-heading-order', `Heading order skips from H${levels[i - 1]} to H${levels[i]} — causes screen reader confusion`);
      }
    }
    return pass('a11y-heading-order', 'Heading order is sequential');
  },
}));

registerRule(defineRule({
  id: 'a11y-form-labels',
  name: 'Form Inputs Have Labels',
  description: 'Every form input must have an associated label',
  category: 'a11y',
  weight: 8,
  run: ({ $ }) => {
    const inputs = $('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"])');
    if (inputs.length === 0) return pass('a11y-form-labels', 'No form inputs found');
    const unlabeled = inputs.filter((_, el) => {
      const id = $(el).attr('id');
      const ariaLabel = $(el).attr('aria-label');
      const ariaLabelledby = $(el).attr('aria-labelledby');
      const hasLabel = id ? $(`label[for="${id}"]`).length > 0 : false;
      const wrapped = $(el).closest('label').length > 0;
      return !hasLabel && !wrapped && !ariaLabel && !ariaLabelledby && !$(el).attr('title');
    }).length;
    if (unlabeled > 0) return warn('a11y-form-labels', `${unlabeled}/${inputs.length} input${unlabeled > 1 ? 's' : ''} without label, aria-label, or aria-labelledby`);
    return pass('a11y-form-labels', `All ${inputs.length} inputs have labels`);
  },
}));

registerRule(defineRule({
  id: 'a11y-landmark-regions',
  name: 'Landmark Regions',
  description: 'Page should have main, nav, and header/footer landmark regions',
  category: 'a11y',
  weight: 6,
  run: ({ $ }) => {
    const hasMain = $('main, [role="main"]').length > 0;
    const hasNav = $('nav, [role="navigation"]').length > 0;
    const missing = [!hasMain && 'main', !hasNav && 'nav'].filter(Boolean);
    if (missing.length > 0) return warn('a11y-landmark-regions', `Missing landmark regions: ${missing.join(', ')} — required for screen reader navigation`);
    return pass('a11y-landmark-regions', 'Main and nav landmark regions present');
  },
}));

registerRule(defineRule({
  id: 'a11y-link-purpose',
  name: 'Link Purpose from Text',
  description: 'Links should be distinguishable by their text alone (WCAG 2.4.4)',
  category: 'a11y',
  weight: 7,
  run: ({ links }) => {
    const GENERIC = new Set(['click here', 'here', 'more', 'read more', 'link', 'this link', 'go']);
    const generic = links.filter((l) => GENERIC.has(l.text.toLowerCase().trim())).length;
    if (generic > 3) return fail('a11y-link-purpose', `${generic} links with generic text (e.g., "click here") — violates WCAG 2.4.4`, { count: generic });
    if (generic > 0) return warn('a11y-link-purpose', `${generic} link${generic > 1 ? 's' : ''} with generic anchor text`);
    return pass('a11y-link-purpose', 'Links have descriptive text');
  },
}));

registerRule(defineRule({
  id: 'a11y-button-labels',
  name: 'Buttons Have Accessible Labels',
  description: 'Buttons must have visible text or aria-label',
  category: 'a11y',
  weight: 6,
  run: ({ $ }) => {
    const buttons = $('button');
    if (buttons.length === 0) return pass('a11y-button-labels', 'No buttons found');
    const unlabeled = buttons.filter((_, el) => {
      const text = $(el).text().trim();
      const ariaLabel = $(el).attr('aria-label');
      const ariaLabelledby = $(el).attr('aria-labelledby');
      const hasImageLabel = $(el).find('img[alt]:not([alt=""]), svg title, [aria-label]').length > 0;
      return !text && !ariaLabel && !ariaLabelledby && !hasImageLabel && !$(el).attr('title');
    }).length;
    if (unlabeled > 0) return warn('a11y-button-labels', `${unlabeled}/${buttons.length} button${unlabeled > 1 ? 's' : ''} without accessible label`);
    return pass('a11y-button-labels', `All ${buttons.length} buttons have labels`);
  },
}));

registerRule(defineRule({
  id: 'a11y-skip-nav',
  name: 'Skip Navigation Link',
  description: 'A skip-to-main-content link helps keyboard users bypass navigation',
  category: 'a11y',
  weight: 4,
  run: ({ $ }) => {
    const skipLink = $('a[href="#main"], a[href="#content"], a[href="#main-content"]').length > 0
      || $('a').filter((_, el) => /skip|jump to main|skip to content/i.test($(el).text())).length > 0;
    if (!skipLink) return warn('a11y-skip-nav', 'No skip-to-main-content link — add one as the first focusable element');
    return pass('a11y-skip-nav', 'Skip navigation link present');
  },
}));

registerRule(defineRule({
  id: 'a11y-tabindex',
  name: 'No Positive tabindex Values',
  description: 'Positive tabindex values create confusing focus order',
  category: 'a11y',
  weight: 4,
  run: ({ $ }) => {
    const positive = $('[tabindex]').filter((_, el) => {
      const val = parseInt($(el).attr('tabindex') ?? '0');
      return val > 0;
    }).length;
    if (positive > 0) return warn('a11y-tabindex', `${positive} element${positive > 1 ? 's' : ''} with positive tabindex — this disrupts natural focus order`);
    return pass('a11y-tabindex', 'No positive tabindex values');
  },
}));
