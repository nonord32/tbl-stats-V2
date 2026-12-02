// src/app/developers/terms/page.tsx
// Terms of use for the public /api/v1 API. Plain English on purpose.
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'TBL Stats API Terms of Use',
  description: 'The simple rules for using the free TBL Stats API.',
  alternates: { canonical: 'https://www.tblstats.com/developers/terms' },
};

export default function ApiTermsPage() {
  return (
    <div className="dev-docs-page">
      <div className="tbl-eyebrow">Developers</div>
      <div>
        <div>
          <h1 className="tbl-display" style={{ fontSize: 48, lineHeight: 0.95, margin: '4px 0 8px' }}>API Terms of Use</h1>
          <p className="dev-docs-sub">Last updated December 2, 2026</p>
        </div>
      </div>
      <article className="dev-docs">
        <p>
          The <Link href="/developers">TBL Stats API</Link> is free for anyone to use. By using it, you
          agree to these terms.
        </p>

        <h2>1. Credit us</h2>
        <p>
          Wherever you show TBL data, show a visible credit that links to tblstats.com, for example:{' '}
          <em>
            Data: <a href="https://www.tblstats.com">TBL Stats</a> / Team Boxing League
          </em>
          .
        </p>

        <h2>2. Don&apos;t resell the raw data</h2>
        <p>
          You can build anything with the data: apps, articles, graphics, fantasy tools, research. You
          can&apos;t sell or license the data itself, or offer it as your own data feed.
        </p>

        <h2>3. Don&apos;t imply an endorsement</h2>
        <p>
          Don&apos;t suggest that Team Boxing League or TBL Stats sponsors, approves or partners with
          your product unless we&apos;ve agreed to that in writing. Team names and logos belong to
          their owners.
        </p>

        <h2>4. Be reasonable with traffic</h2>
        <p>
          Responses are cached for a few minutes, so there&apos;s no need to call the same endpoint more
          than about once a minute. We may limit or block traffic that degrades the service for
          everyone else, and we may add free API keys later. If you need a lot of data, get in touch.
        </p>

        <h2>5. The data comes as is</h2>
        <p>
          We work hard to keep the numbers right, but the API is provided as is, without any
          guarantee of accuracy, completeness or availability. Official results are the
          league&apos;s. We aren&apos;t liable for anything that results from using the data.
        </p>

        <h2>6. Changes</h2>
        <p>
          <code>/api/v1</code> is stable: fields may be added, but nothing is renamed or removed.
          Breaking changes go to a new version, announced at least 6 months before the old one is
          retired. We may update these terms; the date at the top shows the latest version.
        </p>
      </article>
    </div>
  );
}
