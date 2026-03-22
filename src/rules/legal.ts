import { defineRule, pass, warn } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'legal-privacy-policy',
  name: 'Privacy Policy Link',
  description: 'Privacy policy link is legally required in most jurisdictions (GDPR, CCPA)',
  category: 'legal',
  weight: 8,
  run: ({ links }) => {
    const privacyLink = links.find((l) =>
      /privacy(?:-policy)?/i.test(l.href) || /privacy\s*policy/i.test(l.text)
    );
    if (!privacyLink) return warn('legal-privacy-policy', 'No privacy policy link found — required by GDPR, CCPA, and most platform ToS');
    return pass('legal-privacy-policy', 'Privacy policy link present');
  },
}));

registerRule(defineRule({
  id: 'legal-cookie-notice',
  name: 'Cookie Consent Signal',
  description: 'Sites using analytics cookies need a consent mechanism (GDPR)',
  category: 'legal',
  weight: 5,
  run: ({ html, $ }) => {
    const hasCookieBanner = html.toLowerCase().includes('cookie') && (
      html.toLowerCase().includes('consent') ||
      html.toLowerCase().includes('accept') ||
      html.toLowerCase().includes('gdpr') ||
      $('[id*="cookie"], [class*="cookie"], [id*="consent"], [class*="consent"]').length > 0
    );
    if (hasCookieBanner) return pass('legal-cookie-notice', 'Cookie consent mechanism detected');
    const usesAnalytics = html.includes('google-analytics') || html.includes('gtag') || html.includes('_ga') || html.includes('fbq(');
    if (usesAnalytics) return warn('legal-cookie-notice', 'Analytics detected but no cookie consent banner found — GDPR compliance risk');
    return pass('legal-cookie-notice', 'No tracking detected requiring consent banner');
  },
}));

registerRule(defineRule({
  id: 'legal-terms-link',
  name: 'Terms of Service Link',
  description: 'Sites with accounts or payments must link to their Terms of Service',
  category: 'legal',
  weight: 4,
  run: ({ links }) => {
    const termsLink = links.find((l) =>
      /terms(?:-of-(?:service|use))?/i.test(l.href) || /terms\s*of\s*(service|use)/i.test(l.text) || /\btos\b/i.test(l.text)
    );
    if (!termsLink) return warn('legal-terms-link', 'No Terms of Service link found — required if you have user accounts or payments');
    return pass('legal-terms-link', 'Terms of Service link present');
  },
}));
