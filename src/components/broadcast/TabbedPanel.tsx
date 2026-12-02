'use client';
// One clean panel with broadcast-style tabs. Every pane is rendered on the
// server and passed in; this component only switches which one shows, so the
// content stays in the HTML for search engines and no-JS readers.
import { useState, type ReactNode } from 'react';

export interface PanelTab {
  key: string;
  label: string;
  content: ReactNode;
}

export function TabbedPanel({ tabs, note }: { tabs: PanelTab[]; note?: ReactNode }) {
  const [active, setActive] = useState(tabs[0]?.key);
  return (
    <section className="bc-panel">
      <div className="bc-panel__tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={t.key === active}
            aria-controls={`pane-${t.key}`}
            className={`bc-panel__tab${t.key === active ? ' is-on' : ''}`}
            onClick={() => setActive(t.key)}
          >
            {t.label}
          </button>
        ))}
        {note && <span className="bc-panel__note">{note}</span>}
      </div>
      {tabs.map((t) => (
        <div
          key={t.key}
          role="tabpanel"
          id={`pane-${t.key}`}
          aria-labelledby={`tab-${t.key}`}
          hidden={t.key !== active}
          className="bc-panel__pane"
        >
          {t.content}
        </div>
      ))}
    </section>
  );
}
