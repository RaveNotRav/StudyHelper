import React, { useState } from 'react';
import { Play, Sliders, X } from 'lucide-react';

const DIFFICULTIES = [
  { id: 'easy', label: 'Easy', desc: 'Direct recall & 1-step formulas' },
  { id: 'medium', label: 'Medium', desc: 'Relationships, roles & multi-variable math' },
  { id: 'hard', label: 'Hard', desc: 'Nuanced comparisons & reverse solving' },
];

const COUNT_PRESETS = [10, 20, 30];

/**
 * Quiz configuration modal for difficulty, question count, and mode.
 *
 * @param {{
 *   open: boolean,
 *   selectedDocuments: Array<object>,
 *   onClose: () => void,
 *   onGenerate: (config: { difficulty: 'easy' | 'medium' | 'hard', count: number, mode: string }) => void
 * }} props
 */
export function QuizConfigModal({ open, selectedDocuments, onClose, onGenerate }) {
  const [difficulty, setDifficulty] = useState('medium');
  const [count, setCount] = useState(30);
  const [mode, setMode] = useState('mixed');

  if (!open) return null;

  const hasMath = selectedDocuments.some((doc) => doc.hasMath);

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Configure Quiz">
      <div className="neu-card-lg modal-content" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Sliders size={20} color="var(--accent-blue)" />
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Quiz Configuration</h2>
          </div>
          <button
            type="button"
            className="neu-btn neu-btn-icon"
            style={{ width: 34, height: 34 }}
            onClick={onClose}
            aria-label="Close configuration"
          >
            <X size={16} />
          </button>
        </div>

        <div className="neu-inset" style={{ padding: '0.75rem 1rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          <strong>Selected:</strong>{' '}
          {selectedDocuments.map((d) => d.title).join(', ')}
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.5rem' }}>
            Difficulty
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem' }}>
            {DIFFICULTIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`neu-btn ${difficulty === item.id ? 'active' : ''}`}
                style={{
                  flexDirection: 'column',
                  padding: '0.65rem 0.5rem',
                  border: difficulty === item.id ? '2px solid var(--accent-blue)' : undefined,
                }}
                onClick={() => setDifficulty(item.id)}
              >
                <span style={{ fontWeight: 700 }}>{item.label}</span>
              </button>
            ))}
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.4rem' }}>
            {DIFFICULTIES.find((d) => d.id === difficulty)?.desc}
          </p>
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.5rem' }}>
            Question Count
          </label>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            {COUNT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`neu-btn ${count === preset ? 'active' : ''}`}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  border: count === preset ? '2px solid var(--accent-blue)' : undefined,
                }}
                onClick={() => setCount(preset)}
              >
                {preset}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={100}
              aria-label="Custom question count"
              className="neu-input"
              style={{ width: 84, padding: '0.5rem 0.65rem', textAlign: 'center' }}
              value={count}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isInteger(next) && next >= 1 && next <= 100) {
                  setCount(next);
                }
              }}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.5rem' }}>
            Quiz Mode
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {[
              { id: 'mixed', label: 'Mixed (Balanced)' },
              { id: 'multiple_choice', label: 'Multiple Choice' },
              { id: 'identification', label: '1-Word Identification' },
              { id: 'fill_in_blank', label: 'Fill in the Blank' },
              { id: 'true_false', label: 'True / False' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`neu-btn ${mode === m.id ? 'active' : ''}`}
                style={{
                  padding: '0.45rem 0.85rem',
                  fontSize: '0.82rem',
                  border: mode === m.id ? '2px solid var(--accent-blue)' : undefined,
                }}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          {mode === 'mixed' && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.45rem' }}>
              Includes Multiple Choice, 1-Word Identification, Fill-in-the-Blank, and True/False
              {hasMath ? ', plus Problem Solving from detected formulas.' : '.'}
            </p>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.25rem' }}>
          <button type="button" className="neu-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="neu-btn neu-btn-primary"
            onClick={() => onGenerate({ difficulty, count, mode })}
          >
            <Play size={16} />
            Generate Quiz
          </button>
        </div>
      </div>
    </div>
  );
}
