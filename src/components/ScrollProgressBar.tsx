import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

/**
 * Quiet Back-to-Top button that fades in only when scrolling down long briefs or ledgers.
 */
export function ScrollToTopButton({ hidden = false }: { hidden?: boolean }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (hidden) {
      setVisible(false);
      return;
    }
    const handleScroll = () => {
      setVisible(window.scrollY > 360);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [hidden]);

  return (
    <AnimatePresence>
      {visible && !hidden && (
        <motion.button
          type="button"
          key="scroll-top-btn"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to top"
          className="fixed right-5 bottom-5 z-30 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] shadow-[0_6px_18px_-8px_rgba(12,20,30,0.22)] transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-[0.98] no-print"
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Top</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
