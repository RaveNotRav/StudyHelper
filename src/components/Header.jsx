import React from 'react';
import { BookOpen, History, Moon, Sun, Minus, Square, X } from 'lucide-react';

/**
 * Application header preserving the neumorphic StudyHelper Desktop aesthetic.
 *
 * @param {{
 *   activeView: string,
 *   onNavigate: (view: string) => void,
 *   documentCount: number,
 *   theme: 'light' | 'dark',
 *   onToggleTheme: () => void,
 *   quizActive: boolean
 * }} props
 */
export function Header({
  activeView,
  onNavigate,
  documentCount,
  theme,
  onToggleTheme,
  quizActive,
}) {
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron);

  return (
    <header
      className="app-header"
      style={{
        background: 'var(--titlebar-bg)',
        borderBottom: '1px solid var(--border-subtle)',
        padding: 'max(0.75rem, env(safe-area-inset-top)) 1rem 0.75rem 1rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        WebkitAppRegion: isElectron ? 'drag' : undefined,
      }}
    >
      <div className="app-header-brand" style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
        <div
          className="neu-card-sm"
          style={{
            width: 40,
            height: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--accent-gradient)',
            color: '#fff',
          }}
        >
          <BookOpen size={20} />
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '-0.2px' }}>
            StudyHelper
          </div>
          <div className="app-header-tagline" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Turn Notes Into Knowledge
          </div>
        </div>
        <span className="neu-badge neu-badge-blue" style={{ marginLeft: '0.5rem' }}>
          {documentCount} {documentCount === 1 ? 'Saved File' : 'Saved Files'}
        </span>
      </div>

      <div
        className="app-header-nav"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          WebkitAppRegion: isElectron ? 'no-drag' : undefined,
        }}
      >
        <button
          type="button"
          className={`neu-btn ${activeView === 'library' ? 'active' : ''}`}
          onClick={() => onNavigate('library')}
          disabled={quizActive && activeView === 'quiz'}
          style={{ padding: '0.55rem 1rem', fontSize: '0.88rem' }}
        >
          <BookOpen size={16} />
          Library
        </button>

        <button
          type="button"
          className={`neu-btn ${activeView === 'history' ? 'active' : ''}`}
          onClick={() => onNavigate('history')}
          disabled={quizActive && activeView === 'quiz'}
          style={{ padding: '0.55rem 1rem', fontSize: '0.88rem' }}
        >
          <History size={16} />
          History
        </button>

        <button
          type="button"
          className="neu-btn neu-btn-icon"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>

        {isElectron && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: '0.35rem' }}>
            <button
              type="button"
              className="neu-btn neu-btn-icon"
              style={{ width: 32, height: 32 }}
              onClick={() => window.electronAPI.minimizeWindow()}
              aria-label="Minimize window"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="neu-btn neu-btn-icon"
              style={{ width: 32, height: 32 }}
              onClick={() => window.electronAPI.maximizeWindow()}
              aria-label="Maximize window"
            >
              <Square size={12} />
            </button>
            <button
              type="button"
              className="neu-btn neu-btn-icon neu-btn-danger"
              style={{ width: 32, height: 32 }}
              onClick={() => window.electronAPI.closeWindow()}
              aria-label="Close window"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
