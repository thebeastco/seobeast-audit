import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { extractJsonLd, hasPublishedDate, hasUpdatedDate, isArticle } from '../page.js';

registerRule(defineRule({
  id: 'eeat-author-attribution',
  name: 'Author Attribution',
  description: 'Articles should name their author for Experience and Expertise signals',
  category: 'eeat',
  weight: 10,
  run: ({ $, url }) => {
    if (!isArticle({ $, url })) return pass('eeat-author-attribution', 'Not an article — no author needed');
    const hasAuthorMeta = !!$('meta[name="author"]').attr('content');
    const hasAuthorSchema = extractJsonLd($).some((s) => !!s['author']);
    const hasAuthorEl = $('[rel="author"], [itemprop="author"], .author, .byline, [class*="author"]').length > 0;
    if (hasAuthorMeta || hasAuthorSchema || hasAuthorEl) {
      return pass('eeat-author-attribution', 'Author attribution found');
    }
    return warn('eeat-author-attribution', 'No author attribution detected — add byline and author schema for E-E-A-T');
  },
}));

registerRule(defineRule({
  id: 'eeat-publication-date',
  name: 'Publication Date Present',
  description: 'Articles should declare a publication date',
  category: 'eeat',
  weight: 8,
  run: ({ $, url }) => {
    if (!isArticle({ $, url })) return pass('eeat-publication-date', 'Not an article — no publication date needed');
    if (hasPublishedDate($)) return pass('eeat-publication-date', 'Publication date present');
    return warn('eeat-publication-date', 'No publication date found — add for freshness and trust signals');
  },
}));

registerRule(defineRule({
  id: 'eeat-updated-date',
  name: 'Last Updated Date',
  description: 'Showing a recent update date reinforces content currency',
  category: 'eeat',
  weight: 5,
  run: ({ $, url }) => {
    if (hasUpdatedDate($)) return pass('eeat-updated-date', 'Last updated date present');
    if (!isArticle({ $, url })) return pass('eeat-updated-date', 'Not an article — no update date needed');
    return warn('eeat-updated-date', 'No last-updated date — add dateModified to signal content freshness');
  },
}));

registerRule(defineRule({
  id: 'eeat-about-page',
  name: 'About Page Linked',
  description: 'An /about page linked from the site establishes who is behind the content',
  category: 'eeat',
  weight: 7,
  run: ({ links, url }) => {
    if (/\/about(?:-us)?\/?(?:$|[?#])/i.test(url)) return pass('eeat-about-page', 'This is the about page');
    const aboutLink = links.find((l) => /\/about(?:-us)?(?:\/|$)/i.test(l.href) || /\babout\b/i.test(l.text));
    if (aboutLink) return pass('eeat-about-page', 'About page link found');
    return warn('eeat-about-page', 'No /about page linked — add one to establish site identity and authority');
  },
}));

registerRule(defineRule({
  id: 'eeat-contact-page',
  name: 'Contact Information Present',
  description: 'Contact info (email, phone, or /contact page) signals trustworthiness',
  category: 'eeat',
  weight: 6,
  run: ({ links, specialLinks, url }) => {
    if (/\/contact(?:-us)?\/?(?:$|[?#])/i.test(url)) return pass('eeat-contact-page', 'This is the contact page');
    const contactLink = links.find((l) => /\/contact(?:-us)?(?:\/|$)/i.test(l.href) || /\bcontact\b/i.test(l.text));
    if (contactLink || specialLinks.some((l) => l.isValid)) return pass('eeat-contact-page', 'Contact information present');
    return warn('eeat-contact-page', 'No contact information found — add /contact, email, or phone for trust signals');
  },
}));

registerRule(defineRule({
  id: 'eeat-external-citations',
  name: 'External Source Citations',
  description: 'Linking to authoritative external sources demonstrates research quality',
  category: 'eeat',
  weight: 5,
  run: ({ links, $, url }) => {
    if (!isArticle({ $, url })) return pass('eeat-external-citations', 'Not an article — no sources needed');
    const external = links.filter((l) => !l.isInternal && l.href.startsWith('http'));
    const authoritative = external.filter((l) => {
      try {
        const hostname = new URL(l.href).hostname;
        return !/(?:^|\.)(?:twitter|x|facebook|instagram|threads|tiktok|youtube|linkedin|pinterest)\.(?:com|net)$/.test(hostname);
      } catch { return false; }
    });
    if (authoritative.length === 0) return warn('eeat-external-citations', 'No external source citations — link to research, data, or authoritative sources');
    return pass('eeat-external-citations', `${authoritative.length} external citation${authoritative.length > 1 ? 's' : ''}`);
  },
}));
