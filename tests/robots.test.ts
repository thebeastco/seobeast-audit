import { describe, expect, it } from 'vitest';
import { isAllowedByRobots } from '../src/robots.js';
import { check } from './helpers.js';

const AI_BLOCKED = 'User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n';

describe('reading robots.txt', () => {
  it('keeps each group to its own crawlers', () => {
    expect(isAllowedByRobots(AI_BLOCKED, 'Googlebot')).toBe(true);
    expect(isAllowedByRobots(AI_BLOCKED, 'GPTBot')).toBe(false);
    expect(isAllowedByRobots(AI_BLOCKED, 'ClaudeBot')).toBe(false);
  });
  it('lets a named group override the * group', () => {
    const txt = 'User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow:\n';
    expect(isAllowedByRobots(txt, 'Googlebot')).toBe(true);
    expect(isAllowedByRobots(txt, 'Bingbot')).toBe(false);
  });
  it('is not split by blank lines, comments or Windows line ends', () => {
    expect(isAllowedByRobots('User-agent: GPTBot\r\n\r\n# training\r\nDisallow: / # all\r\n', 'GPTBot')).toBe(false);
  });
  it('uses the longest match, wildcards and $', () => {
    const txt = 'User-agent: *\nDisallow: /shop/\nAllow: /shop/public\nDisallow: /*.pdf$';
    expect(isAllowedByRobots(txt, 'Googlebot', '/shop/cart')).toBe(false);
    expect(isAllowedByRobots(txt, 'Googlebot', '/shop/public/a')).toBe(true);
    expect(isAllowedByRobots(txt, 'Googlebot', '/a.pdf')).toBe(false);
    expect(isAllowedByRobots(txt, 'Googlebot', '/a.pdf?x=1')).toBe(true);
  });
});

describe('robots rules', () => {
  const withRobots = (txt: string, body = '') => check({ body, files: { '/robots.txt': txt } });

  it('does not say Google is blocked when only AI bots are', async () => {
    expect((await withRobots(AI_BLOCKED))['crawl-robots-not-blocking-all']).toBe('pass');
  });
  it('fails when Google really is blocked, from the site or the page', async () => {
    expect((await withRobots('User-agent: *\nDisallow: /'))['crawl-robots-not-blocking-all']).toBe('fail');
    expect((await withRobots('User-agent: *\nDisallow: /pricing'))['crawl-robots-not-blocking-all']).toBe('fail');
  });
  it('tells search bots from training bots', async () => {
    const training = await withRobots(AI_BLOCKED);
    expect(training['aeo-gptbot-allowed']).toBe('pass');
    expect(training['aeo-claudebot-allowed']).toBe('pass');
    const search = await withRobots('User-agent: OAI-SearchBot\nUser-agent: Claude-SearchBot\nUser-agent: PerplexityBot\nDisallow: /');
    expect(search['aeo-gptbot-allowed']).toBe('fail');
    expect(search['aeo-claudebot-allowed']).toBe('warn');
    expect(search['aeo-perplexitybot-allowed']).toBe('fail');
  });
  it('only reports CSS and JS the page uses', async () => {
    const page = '<script src="/assets/app.js"></script>';
    expect((await withRobots('User-agent: *\nDisallow: /*.json$', page))['crawl-robots-not-blocking-assets']).toBe('pass');
    expect((await withRobots('User-agent: *\nDisallow: /assets/', page))['crawl-robots-not-blocking-assets']).toBe('fail');
  });
  it('reads noindex from the page and from the header', async () => {
    expect((await check({}))['crawl-meta-noindex']).toBe('pass');
    expect((await check({ head: '<meta name="robots" content="noindex">' }))['crawl-meta-noindex']).toBe('fail');
    expect((await check({ headers: { 'X-Robots-Tag': 'noindex, nofollow' } }))['core-robots-meta']).toBe('fail');
    expect((await check({ headers: { 'X-Robots-Tag': 'otherbot: noindex' } }))['crawl-meta-noindex']).toBe('pass');
  });
});
