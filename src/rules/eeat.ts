import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

registerRule(defineRule({
  id: 'eeat-author-attribution',
  name: 'Author Attribution',
  description: 'Content should attribute authorship for Experience and Expertise signals',
  category: 'eeat',
  weight: 10,
  run: ({ $, html }) => {
    const hasAuthorMeta = !!$('meta[name="author"]').attr('content');
    const hasAuthorSchema = html.includes('"author"');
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
  run: ({ $ }) => {
    const time = $('time[datetime], [itemprop="datePublished"], meta[property="article:published_time"]');
    if (time.length > 0) return pass('eeat-publication-date', 'Publication date present');
    const bodyText = $('body').text();
    if (/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}/i.test(bodyText)) {
      return pass('eeat-publication-date', 'Visible publication date in content');
    }
    return warn('eeat-publication-date', 'No publication date found — add for freshness and trust signals');
  },
}));

registerRule(defineRule({
  id: 'eeat-updated-date',
  name: 'Last Updated Date',
  description: 'Showing a recent update date reinforces content currency',
  category: 'eeat',
  weight: 5,
  run: ({ $ }) => {
    const updated = $('[itemprop="dateModified"], meta[property="article:modified_time"]');
    if (updated.length > 0) return pass('eeat-updated-date', 'Last updated date present');
    return warn('eeat-updated-date', 'No last-updated date — add dateModified to signal content freshness');
  },
}));

registerRule(defineRule({
  id: 'eeat-about-page',
  name: 'About Page Linked',
  description: 'An /about page linked from the site establishes who is behind the content',
  category: 'eeat',
  weight: 7,
  run: ({ links }) => {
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
  run: ({ links, $ }) => {
    const contactLink = links.find((l) => /\/contact(?:-us)?(?:\/|$)/i.test(l.href) || /\bcontact\b/i.test(l.text));
    const mailtoLink = links.find((l) => l.href.startsWith('mailto:'));
    const telLink = links.find((l) => l.href.startsWith('tel:'));
    if (contactLink || mailtoLink || telLink) return pass('eeat-contact-page', 'Contact information present');
    return warn('eeat-contact-page', 'No contact information found — add /contact, email, or phone for trust signals');
  },
}));

registerRule(defineRule({
  id: 'eeat-external-citations',
  name: 'External Source Citations',
  description: 'Linking to authoritative external sources demonstrates research quality',
  category: 'eeat',
  weight: 5,
  run: ({ links }) => {
    const external = links.filter((l) => !l.isInternal && l.href.startsWith('http'));
    const authoritative = external.filter((l) => {
      try {
        const hostname = new URL(l.href).hostname;
        return !/^(twitter|facebook|instagram|tiktok|youtube|linkedin)\.com$/.test(hostname);
      } catch { return false; }
    });
    if (authoritative.length === 0) return warn('eeat-external-citations', 'No external source citations — link to research, data, or authoritative sources');
    return pass('eeat-external-citations', `${authoritative.length} external citation${authoritative.length > 1 ? 's' : ''}`);
  },
}));
