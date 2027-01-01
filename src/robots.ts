/** Reads robots.txt the way RFC 9309 and Google describe. */

interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; pattern: string }[];
}

/** Consecutive user-agent lines share a group; a user-agent line after a rule starts a new one. */
function parseGroups(content: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;

  for (const raw of content.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase().split('/')[0].trim());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      // An empty Disallow allows everything, so it adds no rule.
      if (current && value) current.rules.push({ allow: key === 'allow', pattern: value });
    }
  }
  return groups;
}

function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split(/\*+/)
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
}

/**
 * True when robots.txt lets the crawler fetch the path. A crawler follows the
 * groups that name it, or the * groups if none do. The longest matching rule
 * wins, and Allow wins a tie.
 */
export function isAllowedByRobots(content: string, crawler: string, path = '/'): boolean {
  const name = crawler.toLowerCase();
  const groups = parseGroups(content);
  const own = groups.filter((g) => g.agents.includes(name));
  const chosen = own.length > 0 ? own : groups.filter((g) => g.agents.includes('*'));

  let best: { allow: boolean; length: number } | null = null;
  for (const rule of chosen.flatMap((g) => g.rules)) {
    if (!patternMatches(rule.pattern, path)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) {
      best = { allow: rule.allow, length };
    }
  }
  return best?.allow ?? true;
}
