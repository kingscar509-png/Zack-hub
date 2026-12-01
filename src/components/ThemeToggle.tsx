import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
  variant?: 'compact' | 'full';
}

export function ThemeToggle({
  theme,
  onToggle,
  variant = 'compact',
}: ThemeToggleProps) {
  const isDark = theme === 'dark';

  if (variant === 'full') {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 bg-[#FAFAF8] dark:bg-[#121212] text-[#1F1F1F] dark:text-[#E5E5E5] hover:border-[#FF6B35] dark:hover:border-[#FF6B35] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B35]"
      >
        <span className="flex items-center gap-2.5 text-sm font-medium whitespace-nowrap">
          {isDark ? (
            <Moon className="w-4 h-4 text-[#FF6B35]" aria-hidden="true" />
          ) : (
            <Sun className="w-4 h-4 text-[#FF6B35]" aria-hidden="true" />
          )}
          <span>{isDark ? 'Mode sombre actif' : 'Mode clair actif'}</span>
        </span>
        <span className="text-xs font-medium text-[#FF6B35] whitespace-nowrap">
          {isDark ? 'Passer au clair' : 'Passer au sombre'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 bg-white dark:bg-[#1A1A1A] text-sm font-medium text-[#1F1F1F] dark:text-[#E5E5E5] hover:border-[#FF6B35] dark:hover:border-[#FF6B35] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B35]"
    >
      {isDark ? (
        <>
          <Sun className="w-4 h-4 text-[#FF6B35]" aria-hidden="true" />
          <span>Mode clair</span>
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-[#FF6B35]" aria-hidden="true" />
          <span>Mode sombre</span>
        </>
      )}
    </button>
  );
}
