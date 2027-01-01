import { describe, expect, it } from 'vitest';
import { check, jsonLd } from './helpers.js';

const POST = 'https://example.com/blog/how-to-bake';
const HOME = 'https://example.com/';

describe('structured data', () => {
  it('reads items inside @graph, as Yoast writes them', async () => {
    const r = await check({ url: POST, head: jsonLd({ '@context': 'https://schema.org', '@graph': [
      { '@type': 'Organization' }, { '@type': 'WebPage' }, { '@type': 'BreadcrumbList' }, { '@type': 'Article', datePublished: '2026-01-02' },
    ] }) });
    expect(r).toMatchObject({
      'schema-jsonld-present': 'pass', 'schema-organization': 'pass', 'schema-webpage': 'pass', 'schema-breadcrumb': 'pass',
      'schema-article-date': 'pass', 'schema-article-author': 'fail',
    });
  });
  it('understands several types, full type addresses, subtypes and nested breadcrumbs', async () => {
    const r = await check({ head: jsonLd([
      { '@type': ['Place', 'Dentist'] },
      { '@type': 'https://schema.org/FAQPage', breadcrumb: { '@type': 'BreadcrumbList' } },
    ]) });
    expect(r).toMatchObject({ 'schema-organization': 'pass', 'schema-webpage': 'pass', 'schema-breadcrumb': 'pass' });
  });
  it('still reports what is missing', async () => {
    const r = await check({ head: jsonLd({ '@type': 'Product' }) });
    expect(r).toMatchObject({ 'schema-organization': 'warn', 'schema-webpage': 'warn', 'schema-breadcrumb': 'warn', 'schema-product-has-rating': 'warn' });
    expect((await check({ head: '<script type="application/ld+json">{oops</script>' }))['schema-jsonld-present']).toBe('fail');
  });
});

describe('trust signals', () => {
  it('accepts an email or phone link as contact information', async () => {
    expect((await check({ body: '<a href="mailto:hi@example.com">Email us</a>' }))['eeat-contact-page']).toBe('pass');
    expect((await check({ body: '<a href="tel:+44 20 7946 0000">Call</a>' }))['eeat-contact-page']).toBe('pass');
    expect((await check({ body: '<a href="/pricing">Pricing</a>' }))['eeat-contact-page']).toBe('warn');
  });
  it('expects an author, dates and sources on articles only', async () => {
    const ids = ['eeat-author-attribution', 'eeat-publication-date', 'eeat-updated-date', 'eeat-external-citations', 'content-freshness-signals'];
    const page = await check({});
    const post = await check({ url: POST });
    for (const id of ids) {
      expect(page[id], id).toBe('pass');
      expect(post[id], id).toBe('warn');
    }
  });
  it('reads dates from structured data and from the text', async () => {
    const schema = await check({ url: POST, head: jsonLd({ '@type': 'BlogPosting', author: { name: 'A' }, datePublished: '2026-01-02', dateModified: '2026-02-03' }) });
    expect(schema).toMatchObject({ 'eeat-author-attribution': 'pass', 'eeat-publication-date': 'pass', 'eeat-updated-date': 'pass' });
    expect((await check({ url: POST, body: '<p>Last updated: April 12, 2026</p>' }))['eeat-updated-date']).toBe('pass');
    expect((await check({ url: POST, body: '<p>12 Apr 2026</p>' }))).toMatchObject({ 'eeat-publication-date': 'pass', 'eeat-updated-date': 'warn' });
  });
  it('does not count social profiles as sources', async () => {
    expect((await check({ url: POST, body: '<a href="https://www.facebook.com/x">F</a><a href="https://x.com/x">X</a>' }))['eeat-external-citations']).toBe('warn');
    expect((await check({ url: POST, body: '<a href="https://www.who.int/data">WHO</a>' }))['eeat-external-citations']).toBe('pass');
  });
});

describe('content', () => {
  it('asks for featured articles on the homepage only', async () => {
    expect((await check({}))['content-featured-articles']).toBe('pass');
    expect((await check({ url: HOME }))['content-featured-articles']).toBe('fail');
    const posts = ['/blog/first-post', '/2026/04/second-post', '/en/guides/third-guide'].map((h) => `<a href="${h}">Read it</a>`).join('');
    expect((await check({ url: HOME, body: posts }))['content-featured-articles']).toBe('pass');
  });
  it('finds a blog in the links or the sitemap, and is not fooled by other sites', async () => {
    expect((await check({ body: '<a href="/blog">Our blog</a>' }))['content-blog-presence']).toBe('pass');
    expect((await check({ body: '<a href="https://blog.example.com/">Stories</a>' }))['content-blog-presence']).toBe('pass');
    expect((await check({ body: '<a href="https://blog.example.org/a-post/">Stories</a>' }))['content-blog-presence']).toBe('pass');
    expect((await check({ files: { '/sitemap.xml': '<urlset><url><loc>\nhttps://example.com/blog/a-post\n</loc></url></urlset>' } }))['content-blog-presence']).toBe('pass');
    expect((await check({ body: '<a href="https://newsletter.io/">Partner</a>' }))['content-blog-presence']).toBe('fail');
  });
  it('does not count code as text', async () => {
    const code = `<script>${'const word = 1; '.repeat(200)}</script>`;
    const r = await check({ body: `<div id="root"></div>${code}` });
    expect(r).toMatchObject({ 'content-word-count': 'fail', 'aeo-ssr-rendering': 'fail', 'js-csr-detection': 'warn' });
  });
  it('counts words in neighbouring blocks separately', async () => {
    expect((await check({ body: `<ul>${'<li>word</li>'.repeat(320)}</ul>` }))['content-word-count']).toBe('pass');
  });
  it('ignores punctuation when comparing title and heading', async () => {
    expect((await check({ head: '<title>Sourdough: a guide</title>', body: '<h1>Bake sourdough.</h1>' }))['content-keyword-in-title']).toBe('pass');
  });
  it('does not take an SVG title for a page title', async () => {
    const r = await check({ head: '<title>Real</title>', body: '<svg><title>Logo</title></svg>' });
    expect(r['htmlval-duplicate-title']).toBe('pass');
    expect((await check({ body: '<svg><title>Logo</title></svg>' }))['core-title-present']).toBe('fail');
  });
});

describe('a language front page', () => {
  it('counts as a homepage', async () => {
    expect(await check({ url: 'https://example.com/en' })).toMatchObject({ 'schema-breadcrumb': 'pass', 'url-descriptive': 'pass', 'content-featured-articles': 'fail' });
  });
});

describe('images', () => {
  const svg = async (body: string) => (await check({ body }))['images-inline-svg-title'];

  it('leaves decorative SVGs alone', async () => {
    expect(await svg('<svg aria-hidden="true"></svg>')).toBe('pass');
    expect(await svg('<span aria-hidden="true"><svg></svg></span>')).toBe('pass');
    expect(await svg('<button aria-label="Close"><svg></svg></button>')).toBe('pass');
    expect(await svg('<svg role="img" aria-label="Sales chart"></svg>')).toBe('pass');
    expect(await svg('<svg></svg>')).toBe('warn');
  });
  it('asks for captions only on figures with images', async () => {
    expect((await check({ body: '<figure><blockquote>Hi</blockquote></figure>' }))['images-figure-caption']).toBe('pass');
    expect((await check({ body: '<figure aria-label="Chart"><img src="a.png" alt=""></figure>' }))['images-figure-caption']).toBe('pass');
    expect((await check({ body: '<figure><img src="a.png" alt="A"></figure>' }))['images-figure-caption']).toBe('warn');
  });
  it('has nothing to say about alt text without images', async () => {
    expect((await check({}))['images-alt-meaningful']).toBe('pass');
    expect((await check({ body: '<img src="a.png" alt="IMG_1.png">' }))['images-alt-meaningful']).toBe('warn');
  });
  it('accepts the width attribute the other rules ask for', async () => {
    expect((await check({ body: '<img src="a.webp" alt="A" width="1600" height="900">' }))['mobile-responsive-images']).toBe('pass');
    expect((await check({ body: '<img src="a.webp" alt="A" style="width: 1600px">' }))['mobile-responsive-images']).toBe('warn');
  });
});

describe('performance', () => {
  it('asks for connection hints only for other sites', async () => {
    expect((await check({ body: '<script src="/app.js"></script>' }))['perf-resource-hints']).toBe('pass');
    expect((await check({ body: '<script src="https://cdn.other.com/a.js"></script>' }))['perf-resource-hints']).toBe('warn');
  });
  it('asks for a preloaded image only when there is a large one', async () => {
    expect((await check({ body: '<h1>Text</h1><img src="/logo.svg" alt="Logo">' }))['perf-lcp-preload']).toBe('pass');
    expect((await check({ body: '<img src="/hero.jpg" alt="Hero" width="1200">' }))['perf-lcp-preload']).toBe('warn');
  });
  it('accepts no-cache on a page, but not no-store', async () => {
    expect((await check({ headers: { 'Cache-Control': 'no-cache' } }))['perf-cache-headers']).toBe('pass');
    expect((await check({ headers: { 'Cache-Control': 'no-store' } }))['perf-cache-headers']).toBe('warn');
  });
});

describe('security, accessibility and sharing', () => {
  it('counts loaded files as mixed content, not links', async () => {
    expect((await check({ body: '<a href="http://old.example.org/">Old site</a>' }))['security-mixed-content']).toBe('pass');
    expect((await check({ body: '<img src="http://old.example.org/a.png" alt="A">' }))['security-mixed-content']).toBe('fail');
    expect((await check({ head: '<link rel="stylesheet" href="http://old.example.org/a.css">' }))['security-mixed-content']).toBe('fail');
  });
  it('accepts frame-ancestors in place of X-Frame-Options', async () => {
    expect((await check({ headers: { 'Content-Security-Policy': "frame-ancestors 'none'" } }))['security-x-frame-options']).toBe('pass');
    expect((await check({}))['security-x-frame-options']).toBe('warn');
  });
  it('recognises every way to label a field or button', async () => {
    const ok = await check({ body: '<label>Email <input type="email"></label><button><img src="x.svg" alt="Search"></button>' });
    expect(ok).toMatchObject({ 'a11y-form-labels': 'pass', 'a11y-button-labels': 'pass' });
    const bad = await check({ body: '<input type="email"><button><svg></svg></button>' });
    expect(bad).toMatchObject({ 'a11y-form-labels': 'warn', 'a11y-button-labels': 'warn' });
  });
  it('lets X use the Open Graph title and image', async () => {
    const card = '<meta name="twitter:card" content="summary_large_image">';
    const og = '<meta property="og:title" content="T"><meta property="og:image" content="https://example.com/a.png">';
    expect((await check({ head: card + og }))['social-twitter-card']).toBe('pass');
    expect((await check({ head: card }))['social-twitter-card']).toBe('warn');
  });
  it('treats www and non-www links as the same site', async () => {
    const body = ['/a', '/b', '/c'].map((p) => `<a href="https://www.example.com${p}">Page</a>`).join('');
    expect((await check({ body }))['links-internal-present']).toBe('pass');
  });
});
