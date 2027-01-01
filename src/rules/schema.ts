import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';
import { ARTICLE_TYPES, ORGANIZATION_TYPES, PRODUCT_TYPES, WEBPAGE_TYPES, extractJsonLd, findSchema, isHomepage, schemaTypes } from '../page.js';

registerRule(defineRule({
  id: 'schema-jsonld-present',
  name: 'JSON-LD Schema Present',
  description: 'Structured data in JSON-LD format helps search engines understand content',
  category: 'schema',
  weight: 20,
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    if (schemas.length === 0) return fail('schema-jsonld-present', 'No JSON-LD structured data found — add Organization and WebPage at minimum');
    const types = [...new Set(schemas.flatMap(schemaTypes))];
    return pass('schema-jsonld-present', `JSON-LD found: ${types.join(', ')}`, { types });
  },
}));

registerRule(defineRule({
  id: 'schema-organization',
  name: 'Organization Schema',
  description: 'Organization or LocalBusiness schema establishes site identity',
  category: 'schema',
  weight: 8,
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    const org = findSchema(schemas, ORGANIZATION_TYPES);
    if (!org) return warn('schema-organization', 'No Organization schema found — add it to establish brand identity in Knowledge Graph');
    return pass('schema-organization', `${schemaTypes(org).join(' + ')} schema present`);
  },
}));

registerRule(defineRule({
  id: 'schema-webpage',
  name: 'WebPage Schema',
  description: 'WebPage or similar schema describes the current page to search engines',
  category: 'schema',
  weight: 6,
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    const webpage = findSchema(schemas, WEBPAGE_TYPES);
    if (!webpage) return warn('schema-webpage', 'No WebPage schema found');
    return pass('schema-webpage', `${schemaTypes(webpage).join(' + ')} schema present`);
  },
}));

registerRule(defineRule({
  id: 'schema-breadcrumb',
  name: 'BreadcrumbList Schema',
  description: 'Breadcrumb schema enables rich results and shows site structure',
  category: 'schema',
  weight: 5,
  run: ({ $, url }) => {
    if (isHomepage(url)) return pass('schema-breadcrumb', 'Breadcrumb not required on homepage');
    const schemas = extractJsonLd($);
    const breadcrumb = findSchema(schemas, new Set(['BreadcrumbList']));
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
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    const article = findSchema(schemas, ARTICLE_TYPES);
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
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    const article = findSchema(schemas, ARTICLE_TYPES);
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
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    const faq = findSchema(schemas, new Set(['FAQPage']));
    if (faq) return pass('schema-no-deprecated-faq', 'FAQPage schema found — fine to keep, but Google shows no FAQ rich results for most commercial sites');
    return pass('schema-no-deprecated-faq', 'No FAQPage schema');
  },
}));

registerRule(defineRule({
  id: 'schema-product-has-rating',
  name: 'Product Schema Has Rating',
  description: 'Products with aggregateRating get star-rich SERP results',
  category: 'schema',
  weight: 5,
  run: ({ $ }) => {
    const schemas = extractJsonLd($);
    const product = findSchema(schemas, PRODUCT_TYPES);
    if (!product) return pass('schema-product-has-rating', 'No Product schema — rule not applicable');
    if (!product['aggregateRating']) return warn('schema-product-has-rating', 'Product schema has no aggregateRating — add it once you have real customer reviews, to be eligible for stars in search results');
    return pass('schema-product-has-rating', 'Product aggregateRating present');
  },
}));
