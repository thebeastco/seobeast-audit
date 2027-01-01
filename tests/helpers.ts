import { createAuditor } from '../src/index.js';
import type { AuditResult } from '../src/index.js';

type Reply = string | { status?: number; headers?: Record<string, string>; body?: string };

/** Serves the given addresses and nothing else: no test touches the network. */
export function fakeFetch(pages: Record<string, Reply>, requested: string[] = []): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    requested.push(url);
    const reply = pages[url];
    if (reply === undefined) return new Response('Not found', { status: 404 });
    if (typeof reply === 'string') return new Response(reply);
    return new Response(reply.body ?? null, { status: reply.status ?? 200, headers: reply.headers });
  }) as typeof fetch;
}

export function rules(result: AuditResult): Record<string, string> {
  return Object.fromEntries(result.categoryResults.flatMap((c) => c.results).map((r) => [r.ruleId, r.status]));
}

interface PageOptions {
  url?: string;
  head?: string;
  body?: string;
  headers?: Record<string, string>;
  files?: Record<string, string>;
}

/** Audits one page and returns the status of every rule. */
export async function check({ url = 'https://example.com/pricing', head = '', body = '', headers, files = {} }: PageOptions) {
  const { origin } = new URL(url);
  const pages: Record<string, Reply> = {
    [url]: { headers, body: `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>` },
  };
  for (const [path, text] of Object.entries(files)) pages[origin + path] = text;
  return rules(await createAuditor({ fetchFn: fakeFetch(pages) }).audit(url));
}

export const jsonLd = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
