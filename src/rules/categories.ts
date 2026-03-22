import type { CategoryDefinition } from '../types.js';

export const CATEGORIES: CategoryDefinition[] = [
  { id: 'core',        name: 'Core SEO',          description: 'Title, description, headings, canonical, viewport',         weight: 14 },
  { id: 'performance', name: 'Performance',        description: 'Render-blocking resources, lazy loading, fonts, third-party scripts', weight: 10 },
  { id: 'content',     name: 'Content',            description: 'Word count, headings, thin content, readability',           weight: 10 },
  { id: 'technical',   name: 'Technical SEO',      description: 'Doctype, lang, charset, heading hierarchy, URL canonicals', weight: 7  },
  { id: 'crawl',       name: 'Crawlability',       description: 'robots.txt, sitemap, noindex, crawl directives',            weight: 9  },
  { id: 'links',       name: 'Links',              description: 'Internal links, anchor text, nofollow, external links',     weight: 4  },
  { id: 'security',    name: 'Security',           description: 'HTTPS, HSTS, CSP, security headers',                       weight: 3  },
  { id: 'schema',      name: 'Structured Data',    description: 'JSON-LD schemas, Organization, Article, Breadcrumb',       weight: 9  },
  { id: 'aeo',         name: 'AEO Readiness',      description: 'AI crawler access, llms.txt, passage citability',          weight: 5  },
  { id: 'images',      name: 'Images',             description: 'Alt text, dimensions, lazy load, modern formats',          weight: 5  },
  { id: 'eeat',        name: 'E-E-A-T',            description: 'Author, dates, about page, contact, citations',            weight: 6  },
  { id: 'social',      name: 'Social',             description: 'Open Graph tags, Twitter Card',                            weight: 5  },
  { id: 'mobile',      name: 'Mobile',             description: 'Viewport, font size, tap targets',                         weight: 3  },
  { id: 'a11y',        name: 'Accessibility',      description: 'Heading order, form labels, landmark regions, link purpose', weight: 2 },
  { id: 'url',         name: 'URL Structure',      description: 'URL length, special chars, keyword presence',              weight: 2  },
  { id: 'redirect',    name: 'Redirects',          description: 'Redirect chains, HTTPS enforcement, www consistency',      weight: 2  },
  { id: 'js',          name: 'JavaScript',         description: 'Render-blocking JS, CSR detection',                       weight: 1  },
  { id: 'i18n',        name: 'Internationalization', description: 'lang attribute, hreflang, charset declaration',          weight: 1  },
  { id: 'htmlval',     name: 'HTML Validation',    description: 'Doctype, charset placement, duplicate declarations',       weight: 1  },
  { id: 'legal',       name: 'Legal',              description: 'Privacy policy, cookie notice, terms of service',         weight: 1  },
];

export const CATEGORY_MAP: Map<string, CategoryDefinition> = new Map(
  CATEGORIES.map((c) => [c.id, c])
);
