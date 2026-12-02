'use client';
// Two fighter pickers and a swap button for the Compare page. Changing either
// one navigates to /compare?a=…&b=…, so every matchup has its own shareable
// link and the page itself stays server-rendered.
import { useRouter } from 'next/navigation';

export interface PickerOption {
  slug: string;
  label: string;
  group: string;
}

export function ComparePicker({
  options,
  a,
  b,
  scope,
}: {
  options: PickerOption[];
  a: string;
  b: string;
  scope: string;
}) {
  const router = useRouter();
  const go = (na: string, nb: string) => {
    const q = new URLSearchParams({ a: na, b: nb });
    if (scope !== 'regular') q.set('scope', scope);
    router.push(`/compare?${q.toString()}`, { scroll: false });
  };
  const groups = Array.from(new Set(options.map((o) => o.group)));
  const select = (value: string, onChange: (v: string) => void, label: string) => (
    <label className="bc-picker__field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {options
              .filter((o) => o.group === g)
              .map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
  return (
    <div className="bc-picker">
      {select(a, (v) => go(v, b), 'Red corner')}
      <button type="button" className="bc-picker__swap" onClick={() => go(b, a)} aria-label="Swap fighters">
        Swap
      </button>
      {select(b, (v) => go(a, v), 'Blue corner')}
    </div>
  );
}
