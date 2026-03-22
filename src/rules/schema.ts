import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

function extractJsonLd(html: string): Record<string, unknown>[] {
  const schemas: Record<string, unknown>[] = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (Array.isArray(parsed)) schemas.push(...parsed);
      else schemas.push(parsed);
    } catch { /* ignore malformed */ }
  }
  return schemas;
}

function getType(schema: Record<string, unknown>): string {
  const type = schema['@type'];
  if (Array.isArray(type)) return type[0] as string ?? '';
  return (type as string) ?? '';
}

registerRule(defineRule({
  id: 'schema-jsonld-present',
  name: 'JSON-LD Schema Present',
  description: 'Structured data in JSON-LD format helps search engines understand content',
  category: 'schema',
  weight: 20,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    if (schemas.length === 0) return fail('schema-jsonld-present', 'No JSON-LD structured data found — add Organization and WebPage at minimum');
    const types = schemas.map(getType).filter(Boolean);
    return pass('schema-jsonld-present', `${schemas.length} JSON-LD schema${schemas.length > 1 ? 's' : ''}: ${types.join(', ')}`, { types });
  },
}));

registerRule(defineRule({
  id: 'schema-organization',
  name: 'Organization Schema',
  description: 'Organization or LocalBusiness schema establishes site identity',
  category: 'schema',
  weight: 8,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const org = schemas.find((s) => ['Organization', 'Corporation', 'LocalBusiness', 'Brand'].includes(getType(s)));
    if (!org) return warn('schema-organization', 'No Organization schema found — add it to establish brand identity in Knowledge Graph');
    return pass('schema-organization', `${getType(org)} schema present`);
  },
}));

registerRule(defineRule({
  id: 'schema-webpage',
  name: 'WebPage Schema',
  description: 'WebPage or similar schema describes the current page to search engines',
  category: 'schema',
  weight: 6,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const webpage = schemas.find((s) => {
      const t = getType(s);
      return ['WebPage', 'HomePage', 'AboutPage', 'ContactPage', 'CollectionPage', 'ItemPage'].includes(t);
    });
    if (!webpage) return warn('schema-webpage', 'No WebPage schema found');
    return pass('schema-webpage', `${getType(webpage)} schema present`);
  },
}));

registerRule(defineRule({
  id: 'schema-breadcrumb',
  name: 'BreadcrumbList Schema',
  description: 'Breadcrumb schema enables rich results and shows site structure',
  category: 'schema',
  weight: 5,
  run: ({ html, url }) => {
    const isHomepage = (() => { try { return new URL(url).pathname === '/'; } catch { return false; } })();
    if (isHomepage) return pass('schema-breadcrumb', 'Breadcrumb not required on homepage');
    const schemas = extractJsonLd(html);
    const breadcrumb = schemas.find((s) => getType(s) === 'BreadcrumbList');
    if (!breadcrumb) return warn('schema-breadcrumb', 'No BreadcrumbList schema on interior page — enables breadcrumb rich results');
    return pass('schema-breadcrumb', 'BreadcrumbList schema present');
  },
}));

registerRule(defineRule({
  id: 'schema-article-author',
  name: 'Article Schema Has Author',
  description: 'Article schemas should include an author field for E-E-A-T',
  category: 'schema',
  weight: 7,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const article = schemas.find((s) => ['Article', 'BlogPosting', 'NewsArticle', 'TechArticle'].includes(getType(s)));
    if (!article) return pass('schema-article-author', 'No Article schema — rule not applicable');
    if (!article['author']) return fail('schema-article-author', 'Article schema missing author field — required for E-E-A-T signals');
    return pass('schema-article-author', 'Article schema has author field');
  },
}));

registerRule(defineRule({
  id: 'schema-article-date',
  name: 'Article Schema Has datePublished',
  description: 'Articles should declare publication date for freshness signals',
  category: 'schema',
  weight: 6,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const article = schemas.find((s) => ['Article', 'BlogPosting', 'NewsArticle', 'TechArticle'].includes(getType(s)));
    if (!article) return pass('schema-article-date', 'No Article schema — rule not applicable');
    if (!article['datePublished']) return warn('schema-article-date', 'Article missing datePublished — affects freshness scoring');
    return pass('schema-article-date', 'Article datePublished present');
  },
}));

registerRule(defineRule({
  id: 'schema-no-deprecated-faq',
  name: 'FAQPage Schema Guidance',
  description: 'FAQPage no longer generates rich results for commercial sites since Aug 2023',
  category: 'schema',
  weight: 3,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const faq = schemas.find((s) => getType(s) === 'FAQPage');
    if (faq) return warn('schema-no-deprecated-faq', 'FAQPage schema found — Google removed FAQ rich results for commercial sites in Aug 2023; retain for LLM citation benefit only');
    return pass('schema-no-deprecated-faq', 'No FAQPage schema');
  },
}));

registerRule(defineRule({
  id: 'schema-product-has-rating',
  name: 'Product Schema Has Rating',
  description: 'Products with aggregateRating get star-rich SERP results',
  category: 'schema',
  weight: 5,
  run: ({ html }) => {
    const schemas = extractJsonLd(html);
    const product = schemas.find((s) => getType(s) === 'Product');
    if (!product) return pass('schema-product-has-rating', 'No Product schema — rule not applicable');
    if (!product['aggregateRating']) return warn('schema-product-has-rating', 'Product schema missing aggregateRating — add it for star-rich SERP results');
    return pass('schema-product-has-rating', 'Product aggregateRating present');
  },
}));
