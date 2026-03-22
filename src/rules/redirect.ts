import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'redirect-chain-length',
  name: 'Redirect Chain Length',
  description: 'Each redirect hop adds latency and dilutes PageRank',
  category: 'redirect',
  weight: 10,
  run: ({ redirectChain }) => {
    const chain = redirectChain ?? [];
    if (chain.length === 0) return pass('redirect-chain-length', 'No redirect chain detected');
    if (chain.length === 1) return pass('redirect-chain-length', '1 redirect (acceptable)');
    if (chain.length === 2) return warn('redirect-chain-length', '2 redirect hops — consider reducing to 1 or 0');
    return fail('redirect-chain-length', `${chain.length} redirect hops — each adds latency and leaks PageRank`, { hops: chain.length });
  },
}));

registerRule(defineRule({
  id: 'redirect-https-enforced',
  name: 'HTTP Redirects to HTTPS',
  description: 'HTTP requests should permanently redirect (301) to HTTPS',
  category: 'redirect',
  weight: 10,
  run: ({ url, redirectChain }) => {
    if (!url.startsWith('https://')) return fail('redirect-https-enforced', 'Final URL is not HTTPS');
    const chain = redirectChain ?? [];
    const httpToHttps = chain.some(
      (entry, i) => entry.url.startsWith('http://') && !entry.url.startsWith('https://') && (chain[i + 1]?.url.startsWith('https://') || url.startsWith('https://'))
    );
    if (httpToHttps) return pass('redirect-https-enforced', 'HTTP correctly redirects to HTTPS');
    return pass('redirect-https-enforced', 'HTTPS in use');
  },
}));

registerRule(defineRule({
  id: 'redirect-www-consistent',
  name: 'www vs non-www Consistent',
  description: 'Site should canonicalize to either www or non-www, not both',
  category: 'redirect',
  weight: 6,
  run: ({ url, $}) => {
    const canonical = $('link[rel="canonical"]').attr('href');
    if (!canonical) return warn('redirect-www-consistent', 'No canonical — cannot verify www consistency');
    const urlHasWww = url.includes('://www.');
    const canonicalHasWww = canonical.includes('://www.');
    if (urlHasWww !== canonicalHasWww) {
      return warn('redirect-www-consistent', `URL uses ${urlHasWww ? 'www' : 'non-www'} but canonical uses ${canonicalHasWww ? 'www' : 'non-www'} — ensure redirect is consistent`);
    }
    return pass('redirect-www-consistent', `www preference consistent: ${urlHasWww ? 'www' : 'non-www'}`);
  },
}));

registerRule(defineRule({
  id: 'redirect-canonical-mismatch',
  name: 'No Canonical-Redirect Mismatch',
  description: 'Redirect destination should match the canonical URL',
  category: 'redirect',
  weight: 7,
  run: ({ url, $, redirectChain }) => {
    const canonical = $('link[rel="canonical"]').attr('href')?.trim();
    if (!canonical) return warn('redirect-canonical-mismatch', 'No canonical to compare');
    const chain = redirectChain ?? [];
    if (chain.length === 0) return pass('redirect-canonical-mismatch', 'No redirects to compare');
    try {
      const canonicalUrl = new URL(canonical);
      const pageUrl = new URL(url);
      if (canonicalUrl.pathname !== pageUrl.pathname) {
        return warn('redirect-canonical-mismatch', `Canonical path (${canonicalUrl.pathname}) differs from page path (${pageUrl.pathname})`);
      }
    } catch { /* ignore */ }
    return pass('redirect-canonical-mismatch', 'Redirect destination and canonical are consistent');
  },
}));
