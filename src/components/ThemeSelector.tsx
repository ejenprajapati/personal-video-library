import { ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../types/entities';
import { cn } from '../utils/cn';

interface ThemeSelectorProps {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
  collapsed?: boolean;
}

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

/**
 * Theme selector (Phase 2.2, compact dropdown since Phase 2.2 refinement):
 * expanded/drawer shows an Appearance-labelled native select with the
 * current theme's icon — always fits the sidebar width. The collapsed
 * rail keeps a vertical icon stack (aria-labelled + title tooltips).
 * The underlying preference mechanism is unchanged.
 */
export default function ThemeSelector({
  value,
  onChange,
  collapsed = false,
}: ThemeSelectorProps) {
  if (collapsed) {
    return (
      <div
        role="group"
        aria-label="Theme"
        className="flex flex-col items-center gap-1"
      >
        {OPTIONS.map(({ value: optionValue, label, Icon }) => {
          const active = value === optionValue;
          return (
            <button
              key={optionValue}
              type="button"
              aria-label={label}
              aria-pressed={active}
              title={label}
              onClick={() => onChange(optionValue)}
              className={cn(
                'inline-flex items-center justify-center rounded px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
            </button>
          );
        })}
      </div>
    );
  }

  const CurrentIcon = OPTIONS.find((option) => option.value === value)?.Icon ?? Monitor;

  return (
    <div className="space-y-1.5">
      <span
        id="theme-selector-label"
        className="text-xs font-medium text-muted-foreground"
      >
        Appearance
      </span>
      <div className="relative">
        <CurrentIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <select
          aria-labelledby="theme-selector-label"
          value={value}
          onChange={(event) => onChange(event.target.value as ThemePreference)}
          className="w-full appearance-none rounded-md border border-input bg-background py-2 pr-8 pl-9 text-sm shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {OPTIONS.map(({ value: optionValue, label }) => (
            <option key={optionValue} value={optionValue}>
              {label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    </div>
  );
}
