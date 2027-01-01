import { describe, expect, it } from 'vitest';
import { createAuditor } from '../src/index.js';
import type { AuditContext } from '../src/index.js';
import { registerRule } from '../src/rules/registry.js';
import { defineRule, pass } from '../src/rules/define-rule.js';
import { check, fakeFetch, rules } from './helpers.js';

const HTML = '<!doctype html><html lang="en"><head><title>Home</title></head><body><a href="/a#one">A</a><a href="/a#two">A</a></body></html>';
let seen: AuditContext;
registerRule(defineRule({ id: 'test-spy', name: 'Spy', description: 'Keeps the context', category: 'legal', weight: 0, run: (c) => { seen = c; return pass('test-spy', ''); } }));

describe('files at the root of the site', () => {
  it('treats a web page answered for a missing file as missing', async () => {
    const r = await check({ files: { '/llms.txt': HTML, '/robots.txt': HTML, '/sitemap.xml': HTML } });
    expect(r['aeo-llms-txt-present']).toBe('fail');
    expect(r['crawl-sitemap-present']).toBe('fail');
    expect(r['crawl-robots-txt-accessible']).toBe('warn');
  });
  it('accepts the real files', async () => {
    const r = await check({ files: {
      '/llms.txt': '# Example\n\n## Docs\n- [A](https://example.com/a)',
      '/robots.txt': 'User-agent: *\nAllow: /',
      '/sitemap.xml': '<?xml version="1.0"?><urlset><url><loc>https://example.com/</loc></url></urlset>',
    } });
    expect(r['aeo-llms-txt-present']).toBe('pass');
    expect(r['aeo-llms-txt-valid']).toBe('pass');
    // robots.txt does not mention the sitemap, but it is in the usual place.
    expect(r['crawl-sitemap-present']).toBe('pass');
  });
  it('reports blocked AI crawlers in the context', async () => {
    await check({ files: { '/robots.txt': 'User-agent: GPTBot\nDisallow: /' } });
    expect(seen.aiCrawlerRules).toMatchObject({ gptbot: 'blocked', 'oai-searchbot': 'allowed' });
  });
});

describe('redirects', () => {
  const hop = (location: string) => ({ status: 301, headers: { location } });

  it('judges the page at the address it ends up on', async () => {
    const fetchFn = fakeFetch({
      'http://example.com/': hop('https://example.com/'),
      'https://example.com/': hop('https://www.example.com/'),
      'https://www.example.com/': HTML,
      'https://www.example.com/llms.txt': '# Example',
    });
    const result = await createAuditor({ fetchFn }).audit('http://example.com/');
    expect(result.url).toBe('http://example.com/');
    expect(seen.url).toBe('https://www.example.com/');
    expect(seen.redirectChain).toHaveLength(2);
    expect(rules(result)).toMatchObject({ 'security-https': 'pass', 'redirect-chain-length': 'warn', 'aeo-llms-txt-present': 'pass' });
  });
  it('gives up on a redirect loop', async () => {
    const fetchFn = fakeFetch({ 'https://example.com/': hop('/') });
    await expect(createAuditor({ fetchFn }).audit('https://example.com/')).rejects.toThrow('Too many redirects');
  });
});

describe('crawling', () => {
  it('visits each page once, and reads llms.txt', async () => {
    const requested: string[] = [];
    const fetchFn = fakeFetch({ 'https://example.com/': HTML, 'https://example.com/a': HTML, 'https://example.com/llms.txt': '# Example' }, requested);
    const result = await createAuditor({ fetchFn }).auditWithCrawl('https://example.com/', { maxPages: 5 });
    expect(result.crawledPages).toBe(2);
    expect(requested.filter((u) => u === 'https://example.com/a')).toHaveLength(1);
    expect(rules(result)['aeo-llms-txt-present']).toBe('pass');
  });
  it('keeps to the page limit, given either way', async () => {
    const fetchFn = fakeFetch({ 'https://example.com/': HTML, 'https://example.com/a': HTML });
    expect((await createAuditor({ fetchFn }).auditWithCrawl('https://example.com/', { maxPages: 1 })).crawledPages).toBe(1);
    expect((await createAuditor({ fetchFn }).auditWithCrawl('https://example.com/', 1)).crawledPages).toBe(1);
  });
});
