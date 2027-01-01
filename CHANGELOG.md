# Changelog

## 0.3.0

Fewer false alarms. Scores change, usually upwards, because checks that do not apply to a page no longer count against it.

**Wrong results fixed**

- Structured data inside `@graph` is read, along with lists of types, schema.org subtypes, and nested breadcrumbs.
- robots.txt is read group by group, as RFC 9309 describes. Blocking only AI bots is no longer reported as blocking Google.
- ChatGPT and Claude access is judged by their search bots (`OAI-SearchBot`, `Claude-SearchBot`, `Claude-User`). Blocking `GPTBot` or `ClaudeBot` only opts out of training.
- `aiCrawlerRules` reports `blocked`; it always said `allowed`.
- A web page returned for `/llms.txt`, `/robots.txt` or the sitemap counts as a missing file.
- Redirects are followed step by step. The page is judged at its final address, and `redirectChain` is filled in.
- Ordinary links to `http://` pages are not mixed content.
- Email and phone links count as contact information.
- Script code is not counted as page text, and neighbouring blocks are counted as separate words.
- An SVG `<title>` is not taken for a second page title.
- `X-Robots-Tag: noindex` is detected.
- `/sitemap.xml` is tried when robots.txt does not name a sitemap.

**Checks that now apply only where they make sense**

- Author, dates and sources: articles only. Dates are also read from structured data and visible text.
- Featured articles: homepage only.
- SVG titles, figure captions, alt text quality, image preload and connection hints: only when the page has something to check.

**Crawling**

- `auditWithCrawl` accepts `{ maxPages, concurrency }`, as the README always said, and still accepts numbers.
- Pages are visited once, whatever the `#fragment`, and llms.txt is read.
