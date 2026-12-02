// src/app/developers/page.tsx
//
// The public API docs. Rendered from API.md at build time, so the page and the
// file in the repo can never disagree: edit API.md, and this page follows.
import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { marked } from 'marked';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'TBL Stats API for developers: free Team Boxing League data',
  description:
    'A free, public JSON API for Team Boxing League stats: standings, fighters, matches, schedule, playoffs, awards and advanced stats. No key needed.',
  alternates: { canonical: 'https://www.tblstats.com/developers' },
  openGraph: {
    url: 'https://www.tblstats.com/developers',
    title: 'TBL Stats API | Free Team Boxing League data',
    description: 'Free, public, read-only JSON for every Team Boxing League stat.',
  },
};

function renderDocs(): string {
  const md = fs.readFileSync(path.join(process.cwd(), 'API.md'), 'utf8');
  // The H1 is replaced by the page header below.
  const body = md.replace(/^# .*\n/, '');
  // Links to the live site become relative so they work on preview deploys.
  return (marked.parse(body, { gfm: true, async: false }) as string).replace(
    /href="https:\/\/www\.tblstats\.com\/(developers|api)/g,
    'href="/$1',
  );
}

export default function DevelopersPage() {
  const html = renderDocs();
  return (
    <div className="dev-docs-page">
      <div className="tbl-eyebrow">Developers</div>
      <div>
        <div>
          <h1 className="tbl-display" style={{ fontSize: 48, lineHeight: 0.95, margin: '4px 0 8px' }}>TBL Stats API</h1>
          <p className="dev-docs-sub">
            Free, public, read-only JSON for every Team Boxing League stat. No key needed.{' '}
            <Link href="/developers/terms">Terms of use</Link> ·{' '}
            <a href="/api/v1/openapi.json">OpenAPI spec</a>
          </p>
        </div>
      </div>
      <article className="dev-docs" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
