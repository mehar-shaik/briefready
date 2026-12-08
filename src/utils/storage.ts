import { dedupeBriefDrafts } from '../engine/draftDedupe';
import type { BriefAnalysis } from '../engine/types';

const STORAGE_KEY = 'briefready_workspace_v1';
const THEME_STORAGE_KEY = 'briefready_theme_v3';

export type AppTheme = 'dark' | 'bright';

export function loadTheme(): AppTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'bright' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'bright';
}

export function saveTheme(theme: AppTheme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function applyThemeToDocument(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = theme === 'dark';
  root.classList.toggle('dark', isDark);
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = isDark ? 'dark' : 'only light';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', isDark ? 'dark light' : 'light dark');
  }
}

export interface PersistedWorkspace {
  drafts: BriefAnalysis[];
  activeDraftId: string | null;
}

export function loadWorkspace(): PersistedWorkspace {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { drafts: [], activeDraftId: null };
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    const rawDrafts = Array.isArray(parsed.drafts) ? parsed.drafts : [];
    const drafts = dedupeBriefDrafts(rawDrafts, { stripUntouchedSamples: true });
    const activeDraftId =
      typeof parsed.activeDraftId === 'string' && drafts.some((d) => d.id === parsed.activeDraftId)
        ? parsed.activeDraftId
        : null;

    if (drafts.length !== rawDrafts.length) {
      saveWorkspace({ drafts, activeDraftId });
    }

    return { drafts, activeDraftId };
  } catch {
    return { drafts: [], activeDraftId: null };
  }
}

export function saveWorkspace(state: PersistedWorkspace): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearWorkspaceStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
