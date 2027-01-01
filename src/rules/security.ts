import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'security-https',
  name: 'HTTPS Enforced',
  description: 'Page must be served over HTTPS',
  category: 'security',
  weight: 15,
  run: ({ url }) => {
    if (!url.startsWith('https://')) return fail('security-https', 'Page is served over HTTP — not encrypted');
    return pass('security-https', 'HTTPS enabled');
  },
}));

registerRule(defineRule({
  id: 'security-hsts',
  name: 'HSTS Header',
  description: 'Strict-Transport-Security header should be set',
  category: 'security',
  weight: 12,
  run: ({ headers }) => {
    const hsts = headers['strict-transport-security'];
    if (!hsts) return fail('security-hsts', 'Strict-Transport-Security (HSTS) header missing');
    const maxAgeMatch = hsts.match(/max-age=(\d+)/i);
    const maxAge = maxAgeMatch ? parseInt(maxAgeMatch[1]) : 0;
    if (maxAge < 86400) return fail('security-hsts', `HSTS max-age too short: ${maxAge}s (minimum 86400)`);
    if (maxAge < 31536000) return warn('security-hsts', `HSTS max-age ${maxAge}s — recommend ≥31536000 (1 year)`);
    return pass('security-hsts', `HSTS configured: max-age=${maxAge}`, { maxAge });
  },
}));

registerRule(defineRule({
  id: 'security-csp',
  name: 'Content Security Policy',
  description: 'Content-Security-Policy header reduces XSS attack surface',
  category: 'security',
  weight: 10,
  run: ({ headers }) => {
    const csp = headers['content-security-policy'];
    if (!csp) return warn('security-csp', 'Content-Security-Policy (CSP) header missing');
    if (csp.includes("'unsafe-inline'") && csp.includes("'unsafe-eval'")) {
      return warn('security-csp', "CSP uses both 'unsafe-inline' and 'unsafe-eval' — weakens protection");
    }
    return pass('security-csp', 'CSP header present');
  },
}));

registerRule(defineRule({
  id: 'security-x-frame-options',
  name: 'X-Frame-Options Header',
  description: 'Prevents clickjacking by controlling iframe embedding',
  category: 'security',
  weight: 8,
  run: ({ headers }) => {
    if (/\bframe-ancestors\b/i.test(headers['content-security-policy'] ?? '')) {
      return pass('security-x-frame-options', 'Framing controlled by CSP frame-ancestors');
    }
    const xfo = headers['x-frame-options'];
    if (!xfo) return warn('security-x-frame-options', 'X-Frame-Options header missing — clickjacking protection absent');
    const val = xfo.toUpperCase();
    if (!['DENY', 'SAMEORIGIN'].includes(val)) return warn('security-x-frame-options', `X-Frame-Options value "${xfo}" — use DENY or SAMEORIGIN`);
    return pass('security-x-frame-options', `X-Frame-Options: ${xfo}`);
  },
}));

registerRule(defineRule({
  id: 'security-x-content-type',
  name: 'X-Content-Type-Options',
  description: 'Prevents MIME-type sniffing attacks',
  category: 'security',
  weight: 7,
  run: ({ headers }) => {
    const val = headers['x-content-type-options'];
    if (!val) return warn('security-x-content-type', 'X-Content-Type-Options header missing');
    if (val.toLowerCase() !== 'nosniff') return warn('security-x-content-type', `X-Content-Type-Options should be "nosniff", got "${val}"`);
    return pass('security-x-content-type', 'X-Content-Type-Options: nosniff');
  },
}));

registerRule(defineRule({
  id: 'security-referrer-policy',
  name: 'Referrer-Policy Header',
  description: 'Controls how much referrer information is sent with requests',
  category: 'security',
  weight: 5,
  run: ({ headers }) => {
    const rp = headers['referrer-policy'];
    if (!rp) return warn('security-referrer-policy', 'Referrer-Policy header missing — consider strict-origin-when-cross-origin');
    const safe = ['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin', 'no-referrer-when-downgrade'];
    if (!safe.includes(rp.toLowerCase())) return warn('security-referrer-policy', `Referrer-Policy "${rp}" may leak URL data`);
    return pass('security-referrer-policy', `Referrer-Policy: ${rp}`);
  },
}));

registerRule(defineRule({
  id: 'security-permissions-policy',
  name: 'Permissions-Policy Header',
  description: 'Restricts browser features available to the page',
  category: 'security',
  weight: 4,
  run: ({ headers }) => {
    const pp = headers['permissions-policy'];
    if (!pp) return warn('security-permissions-policy', 'Permissions-Policy header missing');
    return pass('security-permissions-policy', 'Permissions-Policy header present');
  },
}));

registerRule(defineRule({
  id: 'security-mixed-content',
  name: 'No Mixed Content',
  description: 'HTTPS pages should not load resources over HTTP',
  category: 'security',
  weight: 9,
  run: ({ url, $ }) => {
    if (!url.startsWith('https://')) return warn('security-mixed-content', 'Page is not HTTPS — mixed content check skipped');
    // Plain links to http:// pages are not mixed content: nothing is loaded from them.
    const count = $('[src^="http://" i], link[href^="http://" i], form[action^="http://" i], object[data^="http://" i]').filter((_, el) => {
      if (el.tagName !== 'link') return true;
      return /\b(?:stylesheet|icon|preload|modulepreload|prefetch|manifest)\b/i.test($(el).attr('rel') ?? '');
    }).length;
    if (count > 0) return fail('security-mixed-content', `${count} HTTP resource${count > 1 ? 's' : ''} loaded on HTTPS page`, { count });
    return pass('security-mixed-content', 'No mixed content detected');
  },
}));
