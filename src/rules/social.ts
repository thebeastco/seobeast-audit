import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'social-og-title',
  name: 'og:title Present',
  description: 'og:title controls the title shown when shared on social platforms',
  category: 'social',
  weight: 15,
  run: ({ $ }) => {
    const val = $('meta[property="og:title"]').attr('content')?.trim();
    if (!val) return fail('social-og-title', 'og:title missing — social shares will show page URL or raw title');
    return pass('social-og-title', `og:title: "${val.slice(0, 50)}"`);
  },
}));

registerRule(defineRule({
  id: 'social-og-description',
  name: 'og:description Present',
  description: 'og:description appears below the title in social previews',
  category: 'social',
  weight: 8,
  run: ({ $ }) => {
    const val = $('meta[property="og:description"]').attr('content')?.trim();
    if (!val) return warn('social-og-description', 'og:description missing — social shares may not show a description');
    return pass('social-og-description', 'og:description present');
  },
}));

registerRule(defineRule({
  id: 'social-og-image',
  name: 'og:image Present',
  description: 'og:image is the most important OG tag — shared links without it look bare',
  category: 'social',
  weight: 18,
  run: ({ $ }) => {
    const val = $('meta[property="og:image"]').attr('content')?.trim();
    if (!val) return fail('social-og-image', 'og:image missing — shares on Twitter, LinkedIn, Slack, and iMessage will have no preview image');
    try {
      new URL(val);
      return pass('social-og-image', 'og:image present and absolute URL');
    } catch {
      return warn('social-og-image', `og:image "${val}" is not an absolute URL — use https://...`);
    }
  },
}));

registerRule(defineRule({
  id: 'social-og-type',
  name: 'og:type Present',
  description: 'og:type defines content type (website, article, product)',
  category: 'social',
  weight: 5,
  run: ({ $ }) => {
    const val = $('meta[property="og:type"]').attr('content')?.trim();
    if (!val) return warn('social-og-type', 'og:type missing — defaults to "website"');
    return pass('social-og-type', `og:type: ${val}`);
  },
}));

registerRule(defineRule({
  id: 'social-og-url',
  name: 'og:url Present',
  description: 'og:url specifies the canonical URL for the shared content',
  category: 'social',
  weight: 5,
  run: ({ $ }) => {
    const val = $('meta[property="og:url"]').attr('content')?.trim();
    if (!val) return warn('social-og-url', 'og:url missing');
    return pass('social-og-url', 'og:url present');
  },
}));

registerRule(defineRule({
  id: 'social-twitter-card',
  name: 'Twitter Card Tags',
  description: 'Twitter/X card meta tags control link previews on Twitter',
  category: 'social',
  weight: 7,
  run: ({ $ }) => {
    const card = $('meta[name="twitter:card"], meta[property="twitter:card"]').attr('content')?.trim();
    if (!card) return warn('social-twitter-card', 'No Twitter Card meta tags — links on Twitter/X will show as plain text');
    // X uses the Open Graph title and image when its own tags are absent.
    const title = $('meta[name="twitter:title"], meta[property="twitter:title"], meta[property="og:title"]').attr('content');
    const image = $('meta[name="twitter:image"], meta[property="twitter:image"], meta[property="og:image"]').attr('content');
    const missing = [!title && 'twitter:title', !image && 'twitter:image'].filter(Boolean);
    if (missing.length > 0) return warn('social-twitter-card', `twitter:card present but missing: ${missing.join(', ')}`);
    return pass('social-twitter-card', `Twitter Card: ${card}`);
  },
}));
