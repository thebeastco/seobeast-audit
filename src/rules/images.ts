import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

const MODERN_FORMATS = ['.webp', '.avif', '.svg'];
const FILENAME_ALT_PATTERN = /^[\w-]+\.(jpg|jpeg|png|webp|avif|gif|svg|bmp|tif|tiff)$/i;

registerRule(defineRule({
  id: 'images-alt-present',
  name: 'All Images Have Alt Text',
  description: 'img elements must have an alt attribute (empty string is valid for decorative images)',
  category: 'images',
  weight: 12,
  run: ({ images }) => {
    if (images.length === 0) return pass('images-alt-present', 'No images found');
    const missing = images.filter((img) => !img.hasAlt).length;
    if (missing === 0) return pass('images-alt-present', `All ${images.length} images have alt attributes`);
    if (missing / images.length > 0.4) return fail('images-alt-present', `${missing}/${images.length} images missing alt attribute — screen readers and crawlers skip these`, { missing, total: images.length });
    return warn('images-alt-present', `${missing}/${images.length} images missing alt attribute`, { missing, total: images.length });
  },
}));

registerRule(defineRule({
  id: 'images-alt-meaningful',
  name: 'Alt Text is Descriptive',
  description: 'Alt text should describe the image, not be a filename or keyword stuffed string',
  category: 'images',
  weight: 8,
  run: ({ images }) => {
    const withAlt = images.filter((img) => img.hasAlt && img.alt.trim().length > 0);
    if (images.length === 0) return pass('images-alt-meaningful', 'No images found');
    if (withAlt.length === 0) return warn('images-alt-meaningful', 'No non-empty alt text to evaluate');
    const filenameAlts = withAlt.filter((img) => FILENAME_ALT_PATTERN.test(img.alt.trim())).length;
    if (filenameAlts > 0) return warn('images-alt-meaningful', `${filenameAlts} image${filenameAlts > 1 ? 's' : ''} appear to use filename as alt text — write descriptive alt text`);
    return pass('images-alt-meaningful', 'Alt text appears descriptive');
  },
}));

registerRule(defineRule({
  id: 'images-dimensions-specified',
  name: 'Image Dimensions in HTML',
  description: 'Explicit width/height attributes let browsers reserve space before images load',
  category: 'images',
  weight: 9,
  run: ({ images }) => {
    if (images.length === 0) return pass('images-dimensions-specified', 'No images found');
    const missing = images.filter((img) => !img.width || !img.height).length;
    if (missing === 0) return pass('images-dimensions-specified', `All ${images.length} images have explicit dimensions`);
    if (missing / images.length > 0.6) return warn('images-dimensions-specified', `${missing}/${images.length} images missing width/height attributes`, { missing });
    return pass('images-dimensions-specified', `${images.length - missing}/${images.length} images have explicit dimensions`);
  },
}));

registerRule(defineRule({
  id: 'images-lazy-load',
  name: 'Below-Fold Images Lazy Loaded',
  description: 'loading="lazy" defers off-screen images for faster initial load',
  category: 'images',
  weight: 7,
  run: ({ images }) => {
    if (images.length <= 2) return pass('images-lazy-load', 'Few images — lazy loading not critical');
    const lazy = images.filter((img) => img.isLazyLoaded).length;
    const total = images.length;
    if (lazy / total < 0.4 && total > 4) return warn('images-lazy-load', `${total - lazy}/${total} images not lazy loaded`, { lazy, total });
    return pass('images-lazy-load', `${lazy}/${total} images lazy loaded`);
  },
}));

registerRule(defineRule({
  id: 'images-modern-format',
  name: 'Modern Image Formats',
  description: 'WebP and AVIF formats are 25–50% smaller than JPEG/PNG',
  category: 'images',
  weight: 6,
  run: ({ images }) => {
    if (images.length === 0) return pass('images-modern-format', 'No images found');
    const legacy = images.filter((img) => {
      const src = img.src.toLowerCase();
      return (src.endsWith('.jpg') || src.endsWith('.jpeg') || src.endsWith('.png')) && !MODERN_FORMATS.some((f) => src.includes(f));
    }).length;
    const total = images.length;
    if (legacy / total > 0.6) return warn('images-modern-format', `${legacy}/${total} images in legacy format (JPEG/PNG) — convert to WebP/AVIF for better performance`);
    return pass('images-modern-format', `Most images in modern format (${total - legacy}/${total})`);
  },
}));

registerRule(defineRule({
  id: 'images-srcset-present',
  name: 'Responsive Images with srcset',
  description: 'srcset provides different resolutions for different screen densities',
  category: 'images',
  weight: 5,
  run: ({ $ }) => {
    const total = $('img').length;
    if (total === 0) return pass('images-srcset-present', 'No images found');
    const withSrcset = $('img[srcset], picture source[srcset]').length;
    if (total > 3 && withSrcset === 0) return warn('images-srcset-present', 'No images use srcset — add responsive images for better performance on different devices');
    return pass('images-srcset-present', `${withSrcset} responsive image${withSrcset !== 1 ? 's' : ''} with srcset`);
  },
}));

registerRule(defineRule({
  id: 'images-figure-caption',
  name: 'Figures Have Captions',
  description: 'figure elements should include figcaption for context',
  category: 'images',
  weight: 2,
  run: ({ figures }) => {
    const withImages = figures.filter((f) => f.imageCount > 0);
    if (withImages.length === 0) return pass('images-figure-caption', 'No image figures found');
    const missing = withImages.filter((f) => !f.hasFigcaption && !f.hasAccessibleName).length;
    if (missing > 0) return warn('images-figure-caption', `${missing}/${withImages.length} figures missing figcaption`);
    return pass('images-figure-caption', 'All image figures have captions');
  },
}));

registerRule(defineRule({
  id: 'images-inline-svg-title',
  name: 'Inline SVGs Have Title',
  description: 'Inline SVGs need a <title>, or aria-hidden="true" when they are decorative',
  category: 'images',
  weight: 2,
  run: ({ inlineSvgs }) => {
    const meaningful = inlineSvgs.filter((s) => !s.isDecorative);
    if (meaningful.length === 0) return pass('images-inline-svg-title', 'No inline SVGs need a title');
    const missing = meaningful.filter((s) => !s.hasTitle).length;
    if (missing > 0) {
      return warn('images-inline-svg-title', `${missing}/${meaningful.length} inline SVGs have no <title> — add one, or aria-hidden="true" if decorative`);
    }
    return pass('images-inline-svg-title', 'All inline SVGs have titles');
  },
}));
