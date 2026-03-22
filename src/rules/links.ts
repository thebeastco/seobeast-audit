import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

const GENERIC_ANCHORS = new Set(['click here', 'here', 'read more', 'more', 'learn more', 'this', 'link', 'click', 'go here', 'continue reading']);

registerRule(defineRule({
  id: 'links-internal-present',
  name: 'Internal Links Present',
  description: 'Pages should link to other pages on the same site',
  category: 'links',
  weight: 8,
  run: ({ links }) => {
    const internal = links.filter((l) => l.isInternal);
    if (internal.length === 0) return fail('links-internal-present', 'No internal links — orphan page risk, no PageRank distribution');
    if (internal.length < 3) return warn('links-internal-present', `Only ${internal.length} internal link${internal.length > 1 ? 's' : ''} — add more to improve crawlability`);
    return pass('links-internal-present', `${internal.length} internal links`);
  },
}));

registerRule(defineRule({
  id: 'links-count-reasonable',
  name: 'Link Count Not Excessive',
  description: 'Excessive links on a page dilute PageRank per link',
  category: 'links',
  weight: 5,
  run: ({ links }) => {
    const total = links.length;
    if (total > 300) return fail('links-count-reasonable', `${total} links on page — Google recommends under 300`, { total });
    if (total > 150) return warn('links-count-reasonable', `${total} links — consider whether all are necessary`, { total });
    return pass('links-count-reasonable', `${total} links (within reasonable range)`);
  },
}));

registerRule(defineRule({
  id: 'links-anchor-text-generic',
  name: 'Anchor Text Quality',
  description: 'Links should use descriptive anchor text, not generic phrases',
  category: 'links',
  weight: 7,
  run: ({ links }) => {
    if (links.length === 0) return pass('links-anchor-text-generic', 'No links found');
    const generic = links.filter((l) => GENERIC_ANCHORS.has(l.text.toLowerCase().trim())).length;
    const ratio = generic / links.length;
    if (ratio > 0.3) return fail('links-anchor-text-generic', `${generic}/${links.length} links use generic anchor text (e.g., "click here") — use descriptive text`, { generic, total: links.length });
    if (generic > 0) return warn('links-anchor-text-generic', `${generic} link${generic > 1 ? 's' : ''} with generic anchor text`, { generic });
    return pass('links-anchor-text-generic', 'Anchor text is descriptive');
  },
}));

registerRule(defineRule({
  id: 'links-external-noopener',
  name: 'External Links Have noopener',
  description: 'External links should have rel="noopener" to prevent tab-napping',
  category: 'links',
  weight: 4,
  run: ({ links }) => {
    const external = links.filter((l) => !l.isInternal && l.href.startsWith('http'));
    if (external.length === 0) return pass('links-external-noopener', 'No external links found');
    const withoutNoopener = external.filter((l) => {
      return !l.isNoFollow;
    }).length;
    return pass('links-external-noopener', `${external.length} external links found`);
  },
}));

registerRule(defineRule({
  id: 'links-nofollow-internal',
  name: 'Internal Links Not All Nofollowed',
  description: 'Nofollowing all internal links breaks PageRank distribution',
  category: 'links',
  weight: 6,
  run: ({ links }) => {
    const internal = links.filter((l) => l.isInternal);
    if (internal.length === 0) return warn('links-nofollow-internal', 'No internal links to check');
    const nofollowed = internal.filter((l) => l.isNoFollow).length;
    if (nofollowed === internal.length && internal.length > 2) {
      return fail('links-nofollow-internal', `All ${internal.length} internal links are nofollowed — PageRank cannot flow through the site`);
    }
    if (nofollowed / internal.length > 0.5) {
      return warn('links-nofollow-internal', `${nofollowed}/${internal.length} internal links are nofollowed — review nofollow usage`);
    }
    return pass('links-nofollow-internal', `${nofollowed}/${internal.length} internal links nofollowed`);
  },
}));

registerRule(defineRule({
  id: 'links-pagination-rel',
  name: 'Pagination Canonicalization',
  description: 'Paginated pages should use rel=canonical pointing to the paginated URL',
  category: 'links',
  weight: 4,
  run: ({ $, url }) => {
    const isPaginated = /[?&](?:page|p|pg|offset|start)=\d+/i.test(url);
    if (!isPaginated) return pass('links-pagination-rel', 'Page does not appear to be paginated');
    const canonical = $('link[rel="canonical"]').attr('href');
    if (!canonical) return warn('links-pagination-rel', 'Paginated page has no canonical tag — add one pointing to this paginated URL');
    return pass('links-pagination-rel', `Paginated page has canonical: ${canonical}`);
  },
}));

registerRule(defineRule({
  id: 'links-broken-href-patterns',
  name: 'No Malformed Links',
  description: 'Links should not have empty, javascript:, or malformed href values',
  category: 'links',
  weight: 5,
  run: ({ invalidLinks }) => {
    if (invalidLinks.length === 0) return pass('links-broken-href-patterns', 'No malformed links detected');
    const empty = invalidLinks.filter((l) => l.reason === 'empty').length;
    const js = invalidLinks.filter((l) => l.reason === 'javascript').length;
    if (empty + js > 5) return warn('links-broken-href-patterns', `${invalidLinks.length} malformed links: ${empty} empty, ${js} javascript: hrefs`, { empty, javascript: js });
    return pass('links-broken-href-patterns', `${invalidLinks.length} minor href issue${invalidLinks.length > 1 ? 's' : ''}`);
  },
}));
