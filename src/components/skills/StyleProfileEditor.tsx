import {
  reuseFields, reuseKeys, styleLayers, styleLayerKeys, styleMeasurements,
  type StyleProfile, type StyleRules,
} from "@/lib/skills/styleProfile";

export function StyleProfileEditor({ profile, onChange, disabled }: {
  profile: StyleProfile;
  onChange: (rules: StyleRules) => void;
  disabled?: boolean;
}) {
  const { rules } = profile;
  const measured = styleMeasurements(profile);
  return (
    <details className="rounded-lg border border-[var(--border)] p-3">
      <summary className="cursor-pointer text-sm font-medium">查看与编辑七项风格规则</summary>
      <fieldset disabled={disabled} className="mt-3 grid gap-3 sm:grid-cols-2">
        {styleLayerKeys.map((key) => (
          <label key={key} className="block text-xs">
            <span className="font-medium">{styleLayers[key]}</span>
            {measured[key] && <span className="mt-1 block text-[var(--ink-2)]">{measured[key]}</span>}
            <textarea
              aria-label={styleLayers[key]} rows={2} maxLength={600}
              className="studio-field mt-1" placeholder="未指定" value={rules[key] ?? ""}
              onChange={(e) => onChange({ ...rules, [key]: e.target.value || null })}
            />
          </label>
        ))}
        <div className="space-y-2 border-t border-[var(--border)] pt-3 sm:col-span-2">
          <h3 className="text-sm font-medium">复用要点</h3>
          {reuseKeys.map((key) => (
            <label key={key} className="block text-xs">
              {reuseFields[key]}
              <textarea
                rows={1} maxLength={600} className="studio-field mt-1"
                placeholder="未指定" value={rules.reuse[key] ?? ""}
                onChange={(e) => onChange({ ...rules, reuse: { ...rules.reuse, [key]: e.target.value || null } })}
              />
            </label>
          ))}
        </div>
      </fieldset>
    </details>
  );
}
