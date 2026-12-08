import { Moon, Sun } from 'lucide-react';
import type { AppTheme } from '../utils/storage';

export type AppPage =
  | 'reviews'
  | 'new'
  | 'review'
  | 'bulk'
  | 'kit'
  | 'insights'
  | 'results'
  | 'api'
  | 'how';

interface AppHeaderProps {
  page: AppPage;
  theme: AppTheme;
  onNavigate: (
    page: 'reviews' | 'bulk' | 'kit' | 'insights' | 'results' | 'api' | 'how',
  ) => void;
  onToggleTheme: () => void;
  onStartNewReview: () => void;
}

const NAV_ITEMS: Array<{
  id: 'reviews' | 'bulk' | 'kit' | 'insights' | 'api';
  label: string;
}> = [
  { id: 'reviews', label: 'Desk' },
  { id: 'bulk', label: 'Inbox Triage' },
  { id: 'kit', label: 'Guardrails' },
  { id: 'insights', label: 'Patterns' },
  { id: 'api', label: 'Connect' },
];

/**
 * Committed Deep Slate-Navy Shell Header (3-zone Top Bar Contract):
 * Single-line drafting mark + wordmark · 5 clean single-line text links with crisp 2px active rule · Theme toggle + New brief CTA.
 */
export function AppHeader({
  page,
  theme,
  onNavigate,
  onToggleTheme,
  onStartNewReview,
}: AppHeaderProps) {
  const renderNavLinks = (isMobile = false) =>
    NAV_ITEMS.map((item) => {
      const active =
        item.id === 'reviews'
          ? page === 'reviews' || page === 'review' || page === 'how'
          : item.id === 'insights'
            ? page === 'insights' || page === 'results'
            : page === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onNavigate(item.id)}
          aria-current={active ? 'page' : undefined}
          className={`relative inline-flex h-full items-center font-medium transition-colors whitespace-nowrap shrink-0 ${
            isMobile ? 'px-2 text-xs' : 'px-0 text-[13px]'
          } ${
            active
              ? 'text-[var(--ink-shell)]'
              : 'text-[var(--ink-shell-muted)] hover:text-[var(--ink-shell)]'
          }`}
        >
          <span>{item.label}</span>
          {active && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent)]"
            />
          )}
        </button>
      );
    });

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-shell)] bg-[var(--bg-shell-translucent)] text-[var(--ink-shell)] backdrop-blur-md transition-colors duration-200 no-print">
      <div className="mx-auto flex h-14 max-w-[1320px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('reviews')}
          className="inline-flex items-center gap-2.5 text-[16px] font-bold tracking-[-0.025em] text-[var(--ink-shell)] transition-opacity hover:opacity-85 whitespace-nowrap shrink-0"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[var(--accent)]"
          >
            <rect
              x="3.5"
              y="3.5"
              width="17"
              height="17"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="1.9"
            />
            <path
              d="M8 12.2L10.8 15L16.2 9.2"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>BriefReady</span>
        </button>

        {/* Zone 2 (Desktop): 5 Clean Single-Line Text Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden h-full items-center gap-6 md:flex"
        >
          {renderNavLinks(false)}
        </nav>

        {/* Zone 3: Theme Switch + Single Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to bright mode' : 'Switch to dark mode'}
            data-testid="theme-toggle-button"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-shell)] bg-transparent px-2.5 text-xs font-medium text-[var(--ink-shell-muted)] transition-colors hover:bg-[var(--bg-shell-hover)] hover:text-[var(--ink-shell)] whitespace-nowrap shrink-0"
            title={theme === 'dark' ? 'Switch to Bright mode' : 'Switch to Dark mode'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span className="hidden sm:inline">Bright</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStartNewReview}
            className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            New brief
          </button>
        </div>
      </div>

      {/* Mobile Navigation Row (< md): Full-width horizontal tabs with zero clipping */}
      <nav
        aria-label="Mobile navigation"
        className="flex h-10 items-center gap-1 overflow-x-auto border-t border-[var(--border-shell)] px-2 md:hidden"
      >
        {renderNavLinks(true)}
      </nav>
    </header>
  );
}
