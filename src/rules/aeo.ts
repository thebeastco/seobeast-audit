import { defineRule, pass, warn, fail } from './define-rule.js';
import { registerRule } from './registry.js';

type CrawlerEntry = { userAgents: string[]; disallowAll: boolean };

function parseRobotsTxt(content: string): Map<string, { disallowAll: boolean }> {
  const result: Map<string, { disallowAll: boolean }> = new Map();
  let currentAgents: string[] = [];
  let disallowsRoot = false;

  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#') || !line) {
      if (currentAgents.length > 0) {
        for (const a of currentAgents) result.set(a.toLowerCase(), { disallowAll: disallowsRoot });
        currentAgents = [];
        disallowsRoot = false;
      }
      continue;
    }
    const [key, ...rest] = line.split(':');
    const value = rest.join(':').trim();
    if (key.trim().toLowerCase() === 'user-agent') {
      if (currentAgents.length > 0 && disallowsRoot) {
        for (const a of currentAgents) result.set(a.toLowerCase(), { disallowAll: true });
        currentAgents = [];
        disallowsRoot = false;
      }
      currentAgents.push(value);
    } else if (key.trim().toLowerCase() === 'disallow' && (value === '/' || value === '/*')) {
      disallowsRoot = true;
    }
  }
  if (currentAgents.length > 0) {
    for (const a of currentAgents) result.set(a.toLowerCase(), { disallowAll: disallowsRoot });
  }
  return result;
}

function crawlerStatus(robotsMap: Map<string, { disallowAll: boolean }>, crawlerName: string): 'allowed' | 'blocked' | 'unknown' {
  const entry = robotsMap.get(crawlerName.toLowerCase());
  const wildcard = robotsMap.get('*');
  if (entry?.disallowAll) return 'blocked';
  if (wildcard?.disallowAll && !entry) return 'blocked';
  return 'allowed';
}

registerRule(defineRule({
  id: 'aeo-gptbot-allowed',
  name: 'GPTBot Access',
  description: 'GPTBot must not be blocked in robots.txt for ChatGPT visibility',
  category: 'aeo',
  weight: 8,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn('aeo-gptbot-allowed', 'robots.txt inaccessible — cannot verify GPTBot access');
    const map = parseRobotsTxt(robotsTxtContent);
    const status = crawlerStatus(map, 'gptbot');
    if (status === 'blocked') return fail('aeo-gptbot-allowed', 'GPTBot blocked in robots.txt — page invisible to ChatGPT search');
    return pass('aeo-gptbot-allowed', 'GPTBot allowed to crawl');
  },
}));

registerRule(defineRule({
  id: 'aeo-claudebot-allowed',
  name: 'ClaudeBot Access',
  description: 'ClaudeBot should be allowed for Claude AI visibility',
  category: 'aeo',
  weight: 6,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn('aeo-claudebot-allowed', 'robots.txt inaccessible — cannot verify ClaudeBot access');
    const map = parseRobotsTxt(robotsTxtContent);
    const claudeBlocked = crawlerStatus(map, 'claudebot') === 'blocked';
    const anthropicBlocked = crawlerStatus(map, 'anthropic-ai') === 'blocked';
    if (claudeBlocked || anthropicBlocked) {
      return warn('aeo-claudebot-allowed', 'ClaudeBot/anthropic-ai blocked — invisible to Claude AI queries (training block is acceptable, search block is not)');
    }
    return pass('aeo-claudebot-allowed', 'ClaudeBot allowed');
  },
}));

registerRule(defineRule({
  id: 'aeo-perplexitybot-allowed',
  name: 'PerplexityBot Access',
  description: 'PerplexityBot should be allowed for Perplexity AI visibility',
  category: 'aeo',
  weight: 5,
  run: ({ robotsTxtContent }) => {
    if (!robotsTxtContent) return warn('aeo-perplexitybot-allowed', 'robots.txt inaccessible');
    const map = parseRobotsTxt(robotsTxtContent);
    if (crawlerStatus(map, 'perplexitybot') === 'blocked') {
      return fail('aeo-perplexitybot-allowed', 'PerplexityBot blocked — invisible to Perplexity AI citations');
    }
    return pass('aeo-perplexitybot-allowed', 'PerplexityBot allowed');
  },
}));

registerRule(defineRule({
  id: 'aeo-llms-txt-present',
  name: 'llms.txt Present',
  description: '/llms.txt file guides LLMs on how to use site content',
  category: 'aeo',
  weight: 15,
  run: ({ llmsTxtContent }) => {
    if (!llmsTxtContent) return fail('aeo-llms-txt-present', '/llms.txt not found — AI models cannot discover your content structure without it');
    return pass('aeo-llms-txt-present', '/llms.txt present');
  },
}));

registerRule(defineRule({
  id: 'aeo-llms-txt-valid',
  name: 'llms.txt Structure Valid',
  description: 'llms.txt should have a title and at least one section',
  category: 'aeo',
  weight: 8,
  run: ({ llmsTxtContent }) => {
    if (!llmsTxtContent) return warn('aeo-llms-txt-valid', 'No llms.txt to validate');
    const hasTitle = llmsTxtContent.trim().startsWith('#');
    const hasSections = /^##\s+/m.test(llmsTxtContent);
    if (!hasTitle) return warn('aeo-llms-txt-valid', 'llms.txt missing H1 title (#) — add a title describing your site');
    if (!hasSections) return warn('aeo-llms-txt-valid', 'llms.txt has no sections (## headings) — add sections for Docs, API, etc.');
    return pass('aeo-llms-txt-valid', 'llms.txt has title and sections');
  },
}));

registerRule(defineRule({
  id: 'aeo-passage-length',
  name: 'Citation-Optimal Passage Length',
  description: 'Paragraphs should be 80–200 words for AI citation extraction',
  category: 'aeo',
  weight: 12,
  run: ({ $ }) => {
    const paragraphs = $('p').map((_, el) => $(el).text().trim().split(/\s+/).length).get() as number[];
    const substantive = paragraphs.filter((n) => n > 20);
    if (substantive.length === 0) return warn('aeo-passage-length', 'No substantive paragraphs found (>20 words)');
    const tooLong = substantive.filter((n) => n > 250).length;
    const tooShort = substantive.filter((n) => n < 40).length;
    const total = substantive.length;
    if (tooLong / total > 0.5) return warn('aeo-passage-length', `${tooLong}/${total} paragraphs exceed 250 words — hard for AI to extract precise citations`);
    if (tooShort / total > 0.5) return warn('aeo-passage-length', `${tooShort}/${total} paragraphs are under 40 words — too short for meaningful citation`);
    return pass('aeo-passage-length', `${total} paragraphs in citation-optimal range`);
  },
}));

registerRule(defineRule({
  id: 'aeo-direct-answers',
  name: 'Direct Answer Structure',
  description: 'H2/H3 sections should begin with a direct answer in the first sentence',
  category: 'aeo',
  weight: 12,
  run: ({ $ }) => {
    const headings = $('h2, h3');
    if (headings.length === 0) return warn('aeo-direct-answers', 'No H2/H3 headings found — structure needed for AI citation');
    let directCount = 0;
    headings.each((_, el) => {
      const nextP = $(el).next('p');
      const text = nextP.text().trim();
      if (text && text.length > 30 && !text.toLowerCase().startsWith('in this')) directCount++;
    });
    const ratio = directCount / headings.length;
    if (ratio < 0.3) return warn('aeo-direct-answers', `Only ${directCount}/${headings.length} sections lead with direct content — AI models prefer immediate answers`);
    return pass('aeo-direct-answers', `${directCount}/${headings.length} sections have direct follow-up content`);
  },
}));

registerRule(defineRule({
  id: 'aeo-structured-definitions',
  name: 'Definition-Style Answers',
  description: 'Content should include definition-style answers for extractability',
  category: 'aeo',
  weight: 10,
  run: ({ $ }) => {
    const bodyText = $('body').text().toLowerCase();
    const definitionPatterns = [' is a ', ' is an ', ' refers to ', ' means ', ' defined as ', ' is the process of '];
    const matches = definitionPatterns.filter((p) => bodyText.includes(p)).length;
    if (matches === 0) return warn('aeo-structured-definitions', 'No definition patterns detected — AI models prefer content with clear definitions');
    return pass('aeo-structured-definitions', `${matches} definition pattern${matches > 1 ? 's' : ''} detected`);
  },
}));

registerRule(defineRule({
  id: 'aeo-ssr-rendering',
  name: 'Server-Side Rendering',
  description: 'HTML should contain meaningful content without JavaScript execution',
  category: 'aeo',
  weight: 10,
  run: ({ html, $ }) => {
    const bodyText = $('body').text().trim();
    const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
    if (wordCount < 50) {
      return fail('aeo-ssr-rendering', `Only ${wordCount} words visible in static HTML — page may require JS rendering, invisible to AI crawlers`);
    }
    const hasAppDiv = html.includes('id="app"') || html.includes('id="root"') || html.includes('id="__next"');
    if (hasAppDiv && wordCount < 150) {
      return warn('aeo-ssr-rendering', `Client-side app detected with low static word count (${wordCount}) — verify SSR/SSG is enabled`);
    }
    return pass('aeo-ssr-rendering', `${wordCount} words visible in static HTML`);
  },
}));

registerRule(defineRule({
  id: 'aeo-factual-citations',
  name: 'Factual Citation Signals',
  description: 'Statistics and claims should have source citations',
  category: 'aeo',
  weight: 14,
  run: ({ $ }) => {
    const bodyText = $('body').text();
    const hasStats = /\d+%|\d+ percent|\d+ million|\d+ billion/i.test(bodyText);
    const hasCitations = $('a[href*="study"], a[href*="research"], a[href*="report"], cite, blockquote').length > 0;
    if (hasStats && !hasCitations) {
      return fail('aeo-factual-citations', 'Statistics found but no source citations detected — AI models weight cited claims higher');
    }
    if (hasCitations) return pass('aeo-factual-citations', 'Source citations present');
    return pass('aeo-factual-citations', 'No unattributed statistics detected');
  },
}));
