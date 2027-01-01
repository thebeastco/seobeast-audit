import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { pageTitles } from '../page.js';

registerRule(defineRule({
  id: 'htmlval-doctype',
  name: 'HTML5 Doctype Present',
  description: '<!DOCTYPE html> is required for standards mode rendering',
  category: 'htmlval',
  weight: 10,
  run: ({ html }) => {
    if (/^\s*<!doctype\s+html\s*>/i.test(html.trim())) return pass('htmlval-doctype', 'HTML5 doctype present');
    if (/<!doctype/i.test(html)) return warn('htmlval-doctype', 'Doctype found but not HTML5 — use <!DOCTYPE html>');
    return fail('htmlval-doctype', 'No doctype declaration — page renders in quirks mode');
  },
}));

registerRule(defineRule({
  id: 'htmlval-charset-early',
  name: 'Charset Declared Early',
  description: 'Charset meta tag must appear within the first 1024 bytes',
  category: 'htmlval',
  weight: 7,
  run: ({ html }) => {
    const first1024 = html.slice(0, 1024);
    const hasCharset = /<meta[^>]+charset/i.test(first1024);
    if (!hasCharset) {
      const hasAnywhere = /<meta[^>]+charset/i.test(html);
      if (hasAnywhere) return warn('htmlval-charset-early', 'Charset meta appears after 1024 bytes — move it to the top of <head>');
      return fail('htmlval-charset-early', 'No charset declaration found — add <meta charset="utf-8"> as first child of <head>');
    }
    return pass('htmlval-charset-early', 'Charset declared within first 1024 bytes');
  },
}));

registerRule(defineRule({
  id: 'htmlval-meta-charset-unique',
  name: 'Single Charset Declaration',
  description: 'Multiple charset declarations can cause parsing inconsistencies',
  category: 'htmlval',
  weight: 5,
  run: ({ $ }) => {
    const count = $('meta[charset]').length + $('meta[http-equiv="Content-Type"]').length;
    if (count > 1) return warn('htmlval-meta-charset-unique', `${count} charset declarations found — remove duplicates`);
    return pass('htmlval-meta-charset-unique', 'Single charset declaration');
  },
}));

registerRule(defineRule({
  id: 'htmlval-duplicate-title',
  name: 'Single Title Tag',
  description: 'Multiple title tags cause unpredictable SERP titles',
  category: 'htmlval',
  weight: 6,
  run: ({ $ }) => {
    const count = pageTitles($).length;
    if (count > 1) return fail('htmlval-duplicate-title', `${count} <title> tags found — only one is valid`);
    return pass('htmlval-duplicate-title', 'Single title tag');
  },
}));
