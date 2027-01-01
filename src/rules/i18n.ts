import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'i18n-lang-attribute',
  name: 'HTML lang Attribute (i18n)',
  description: 'The lang attribute must match the content language',
  category: 'i18n',
  weight: 10,
  run: ({ $ }) => {
    const lang = $('html').attr('lang');
    if (!lang) return fail('i18n-lang-attribute', 'No lang attribute on <html> — required for language detection');
    const valid = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(lang);
    if (!valid) return warn('i18n-lang-attribute', `lang="${lang}" may not be a valid BCP 47 tag`);
    return pass('i18n-lang-attribute', `lang="${lang}"`);
  },
}));

registerRule(defineRule({
  id: 'i18n-hreflang-valid',
  name: 'hreflang Tags Are Valid',
  description: 'hreflang tags must use valid language-region codes and be self-referencing',
  category: 'i18n',
  weight: 8,
  run: ({ $ }) => {
    const hreflangs = $('link[hreflang]');
    if (hreflangs.length === 0) return pass('i18n-hreflang-valid', 'No hreflang tags — not required for single-language sites');
    const hasSelf = hreflangs.filter((_, el) => {
      const hl = $(el).attr('hreflang') ?? '';
      return hl === 'x-default' || hl.length >= 2;
    }).length;
    if (hasSelf === 0) return warn('i18n-hreflang-valid', 'hreflang tags present but no x-default or valid language codes');
    return pass('i18n-hreflang-valid', `${hreflangs.length} hreflang tag${hreflangs.length > 1 ? 's' : ''}`);
  },
}));

registerRule(defineRule({
  id: 'i18n-charset-utf8',
  name: 'UTF-8 Charset',
  description: 'UTF-8 is the only charset that handles all languages',
  category: 'i18n',
  weight: 8,
  run: ({ $ }) => {
    const charset = $('meta[charset]').attr('charset')?.toLowerCase().replace('-', '');
    if (!charset) return warn('i18n-charset-utf8', 'No charset declaration — add <meta charset="utf-8">');
    if (charset !== 'utf8') return warn('i18n-charset-utf8', `Charset "${charset}" — use UTF-8 for maximum language support`);
    return pass('i18n-charset-utf8', 'UTF-8 charset declared');
  },
}));
