import { Monitor, Moon, Sun } from 'lucide-react';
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
 * Theme selector (Phase 2.2): Light / Dark / System segmented control.
 * In the collapsed rail it becomes a vertical icon stack (aria-labelled,
 * native tooltips via title). Active choice is aria-pressed + filled.
 */
export default function ThemeSelector({
  value,
  onChange,
  collapsed = false,
}: ThemeSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Theme"
      className={cn(
        collapsed
          ? 'flex flex-col items-center gap-1'
          : 'flex items-center gap-1 rounded-md border border-border p-1',
      )}
    >
      {!collapsed && (
        <span className="px-1 text-xs font-medium text-muted-foreground">
          Theme
        </span>
      )}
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
              'inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {!collapsed && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
