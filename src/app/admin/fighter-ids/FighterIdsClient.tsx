"use client";
// src/app/admin/fighter-ids/FighterIdsClient.tsx
// Fighter ID data check. Open it after each fight night: anything listed here
// needs a fix on the Data tab of the season's Google Sheet.

import { useState } from "react";
import type { FighterIdReport } from "@/lib/fighterIds/core";

type Report = FighterIdReport & { season: string };

const mono: React.CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: 12,
};

function rowsLabel(rows: number[]): string {
  if (rows.length <= 8) return rows.join(", ");
  return `${rows.slice(0, 8).join(", ")} and ${rows.length - 8} more`;
}

function Section({
  title,
  help,
  count,
  children,
}: {
  title: string;
  help: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="card" style={{ padding: 16, marginBottom: 16 }}>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>
        {title} {count === 0 ? "✓" : `(${count})`}
      </h2>
      <p
        style={{
          ...mono,
          color: "var(--text-muted)",
          marginBottom: count ? 12 : 0,
        }}
      >
        {help}
      </p>
      {count > 0 && children}
    </section>
  );
}

export function FighterIdsClient() {
  const [secret, setSecret] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(e?: React.FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/fighter-ids", {
        headers: { Authorization: `Bearer ${secret}` },
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
      setReport(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  if (!report) {
    return (
      <main
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <div
          className="card"
          style={{ width: "100%", maxWidth: 360, padding: 32 }}
        >
          <h1 style={{ fontSize: 18, marginBottom: 16 }}>Fighter ID check</h1>
          <form
            onSubmit={load}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <input
              type="password"
              placeholder="Admin secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              className="auth-input"
              autoFocus
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ justifyContent: "center" }}
              disabled={loading}
            >
              {loading ? "Checking…" : "Run check"}
            </button>
            {error && (
              <p style={{ ...mono, color: "var(--red, #c00)" }}>{error}</p>
            )}
          </form>
        </div>
      </main>
    );
  }

  const t = report.totals;
  return (
    <main>
      <div className="page container" style={{ maxWidth: 860 }}>
        <div
          className="page-header"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <h1>Fighter ID check · {report.season}</h1>
            <p className="subtitle">
              {report.ok
                ? "All good. Every fighter row has a Fighter ID and nothing conflicts."
                : "Fix the items below on the Data tab of the Google Sheet. Row numbers match the sheet."}
            </p>
          </div>
          <button className="btn" onClick={() => load()} disabled={loading}>
            {loading ? "Checking…" : "Check again"}
          </button>
        </div>

        <p style={{ ...mono, marginBottom: 16 }}>
          {t.fighters_with_id} of {t.fighters} fighters have an ID ·{" "}
          {t.rows_with_id} of {t.rows} rows filled in
        </p>

        <Section
          title="Fighters with no ID"
          help="Give each one an ID in the Fighter ID column. Use their existing ID if they already have one (check the spelling)."
          count={report.missing_ids.length}
        >
          <table style={{ width: "100%", ...mono }}>
            <tbody>
              {report.missing_ids.map((m) => (
                <tr key={m.name}>
                  <td style={{ padding: "4px 8px 4px 0" }}>{m.name}</td>
                  <td style={{ padding: 4, color: "var(--text-muted)" }}>
                    rows {rowsLabel(m.rows)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section
          title="Fighters missing the ID on some rows"
          help="This fighter has an ID, but some of their rows are blank. Copy the ID onto those rows."
          count={report.partly_filled.length}
        >
          <table style={{ width: "100%", ...mono }}>
            <tbody>
              {report.partly_filled.map((m) => (
                <tr key={m.name}>
                  <td style={{ padding: "4px 8px 4px 0" }}>
                    {m.name} (ID {m.id})
                  </td>
                  <td style={{ padding: 4, color: "var(--text-muted)" }}>
                    rows {rowsLabel(m.rows_without_id)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section
          title="One ID used with different names"
          help="Usually a typo or a nickname, and the site already treats them as one fighter. If they are really two people, give one of them a new ID."
          count={report.id_with_several_names.length}
        >
          <ul style={mono}>
            {report.id_with_several_names.map((m) => (
              <li key={m.id}>
                ID {m.id}: {m.names.join(" / ")}
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="One name with different IDs"
          help="Fine only if these really are different people with the same name. Otherwise use one ID on every row."
          count={report.name_with_several_ids.length}
        >
          <ul style={mono}>
            {report.name_with_several_ids.map((m) => (
              <li key={m.name}>
                {m.name}: IDs {m.ids.join(", ")}
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Opponent name doesn't match the bout"
          help="The Opponent Name column on this row names someone other than the fighter on the other row of the same round. The site uses the other row, so this is only a sheet tidy-up."
          count={report.opponent_mismatches.length}
        >
          <table style={{ width: "100%", ...mono }}>
            <tbody>
              {report.opponent_mismatches.slice(0, 200).map((m) => (
                <tr key={m.row}>
                  <td style={{ padding: "4px 8px 4px 0" }}>row {m.row}</td>
                  <td style={{ padding: 4 }}>{m.fighter}</td>
                  <td style={{ padding: 4, color: "var(--text-muted)" }}>
                    says &ldquo;{m.opponent_name_column}&rdquo;, other row is
                    &ldquo;{m.other_row_fighter}&rdquo;
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
    </main>
  );
}
