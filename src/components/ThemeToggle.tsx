import type { ThemeMode } from '../lib/theme.ts';
import { MoonIcon, SunIcon } from './ProofMarks.tsx';

interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
}

export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={isDark}
      className="relative inline-flex items-center justify-center w-10 h-10 rounded-full border border-line-strong bg-transparent text-ink hover:bg-surface cursor-pointer transition-colors duration-200 shrink-0"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-[250ms] ease-out motion-reduce:transition-none ${
          isDark ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-75'
        }`}
      >
        <SunIcon size={18} />
      </span>
      <span
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-[250ms] ease-out motion-reduce:transition-none ${
          isDark ? 'opacity-0 rotate-90 scale-75' : 'opacity-100 rotate-0 scale-100'
        }`}
      >
        <MoonIcon size={18} />
      </span>
    </button>
  );
}
