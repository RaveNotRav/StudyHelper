import React, { useEffect, useMemo, useState } from 'react';
import { Info, Play, Sliders, X } from 'lucide-react';
import { generateQuiz } from '../quiz/engine/index.js';

const DIFFICULTIES = [
  { id: 'easy', label: 'Easy', desc: 'Direct recall & 1-step formulas' },
  { id: 'medium', label: 'Medium', desc: 'Relationships, roles & multi-variable math' },
  { id: 'hard', label: 'Hard', desc: 'Nuanced comparisons & reverse solving' },
];

const COUNT_PRESETS = [10, 20, 30];
const PREVIEW_CACHE = new Map();
const MAX_PREVIEW_CACHE = 30;

/**
 * Quiz configuration modal for difficulty, question count, and mode.
 * Computes pre-flight available question count and clamps requested count
 * so concise modules never silently drop questions in QuizRunner.
 *
 * @param {{
 *   open: boolean,
 *   selectedDocuments: Array<object>,
 *   onClose: () => void,
 *   onGenerate: (config: { difficulty: 'easy' | 'medium' | 'hard', count: number, mode: string, previewFallback?: object | null }) => void | Promise<void>,
 *   generating?: boolean
 * }} props
 */
export function QuizConfigModal({ open, selectedDocuments, onClose, onGenerate, generating = false }) {
  const [difficulty, setDifficulty] = useState('medium');
  const [count, setCount] = useState(30);
  const [mode, setMode] = useState('mixed');

  const quizInput = useMemo(() => {
    if (selectedDocuments.length === 0) return null;
    if (selectedDocuments.length === 1) return selectedDocuments[0];
    const combinedText = selectedDocuments
      .map((d) => d.parsedText || '')
      .filter(Boolean)
      .join('\n\n');
    return { parsedText: combinedText };
  }, [selectedDocuments]);

  const previewQuiz = useMemo(() => {
    if (!open || !quizInput) return null;
    const cacheKey = `${selectedDocuments.map((d) => `${d.id}:${d.uploadDate || ''}`).join('|')}::${mode}::${difficulty}`;
    if (PREVIEW_CACHE.has(cacheKey)) {
      return PREVIEW_CACHE.get(cacheKey);
    }
    const result = generateQuiz(quizInput, {
      mode,
      count: 30,
      difficulty,
      seed: 1,
      strictCoreMixed: mode === 'mixed',
      singleWordOnly: mode === 'mixed' || mode === 'identification',
    });
    if (PREVIEW_CACHE.size >= MAX_PREVIEW_CACHE) {
      PREVIEW_CACHE.delete(PREVIEW_CACHE.keys().next().value);
    }
    PREVIEW_CACHE.set(cacheKey, result);
    return result;
  }, [open, quizInput, selectedDocuments, mode, difficulty]);

  const availableCount =
    previewQuiz?.totalValidQuestions ?? previewQuiz?.questions?.length ?? 0;

  const selectedDocKey = useMemo(
    () => selectedDocuments.map((d) => d.id).join('|'),
    [selectedDocuments],
  );

  // Reset default count to 30 only when opening the modal or changing selected documents;
  // never overwrite a smaller user-selected count when switching mode or difficulty.
  useEffect(() => {
    if (!open) return;
    setCount(30);
  }, [open, selectedDocKey]);

  if (!open) return null;

  const hasMath = selectedDocuments.some((doc) => doc.hasMath);
  const effectiveMax = Math.max(1, availableCount);
  const clampedCount = availableCount > 0 ? Math.min(count, availableCount) : count;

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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <label style={{ fontWeight: 700, fontSize: '0.9rem' }}>
              Question Count
            </label>
            {availableCount > 0 && availableCount < 30 && (
              <span
                className="neu-badge neu-badge-blue"
                style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 600 }}
              >
                <Info size={12} />
                Up to {availableCount} unique questions available for this lesson
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            {COUNT_PRESETS.map((preset) => {
              const isDisabled = preset > availableCount;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={isDisabled}
                  className={`neu-btn ${clampedCount === preset ? 'active' : ''}`}
                  style={{
                    flex: 1,
                    padding: '0.55rem',
                    opacity: isDisabled ? 0.45 : 1,
                    cursor: isDisabled ? 'not-allowed' : 'pointer',
                    border: clampedCount === preset ? '2px solid var(--accent-blue)' : undefined,
                  }}
                  onClick={() => setCount(preset)}
                >
                  {preset}
                </button>
              );
            })}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <label
                htmlFor="custom-question-count"
                style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}
              >
                Custom
              </label>
              <input
                id="custom-question-count"
                type="number"
                min={1}
                max={effectiveMax}
                disabled={availableCount === 0}
                aria-label="Custom question count"
                className="neu-input"
                style={{ width: 72, padding: '0.5rem 0.55rem', textAlign: 'center' }}
                value={clampedCount}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (Number.isInteger(next) && next >= 1) {
                    setCount(availableCount > 0 ? Math.min(next, availableCount) : next);
                  }
                }}
              />
            </div>
          </div>
          {availableCount === 0 && (
            <p role="alert" style={{ fontSize: '0.8rem', color: 'var(--accent-rose)', marginTop: '0.45rem', fontWeight: 600 }}>
              No valid questions available for this mode in the selected lesson.
            </p>
          )}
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
          <button type="button" className="neu-btn" disabled={generating} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="neu-btn neu-btn-primary"
            disabled={availableCount === 0 || generating}
            onClick={() =>
              onGenerate({
                difficulty,
                count: clampedCount,
                mode,
                previewFallback: previewQuiz,
              })
            }
          >
            <Play size={16} />
            {generating ? 'Generating with AI...' : 'Generate Quiz'}
          </button>
        </div>
      </div>
    </div>
  );
}
