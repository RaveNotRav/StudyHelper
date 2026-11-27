import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle } from 'lucide-react';

const TYPE_LABELS = {
  multiple_choice: 'Multiple Choice',
  true_false: 'True / False',
  identification: 'Identification',
  fill_in_blank: 'Fill in the Blank',
  problem_solving: 'Problem Solving',
};

/**
 * Interactive quiz runner supporting all 5 question types.
 *
 * @param {{
 *   quiz: { questions: Array<object>, difficulty: string, mode: string, message?: string },
 *   answers: Record<string, unknown>,
 *   onAnswerChange: (questionId: string, value: unknown) => void,
 *   onSubmit: () => void,
 *   onExit: () => void
 * }} props
 */
export function QuizRunner({ quiz, answers, onAnswerChange, onSubmit, onExit }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const questions = quiz?.questions ?? [];
  const current = questions[currentIndex];

  if (!current) {
    return (
      <div className="neu-card" style={{ padding: '2rem', maxWidth: 640, margin: '2rem auto', textAlign: 'center' }}>
        <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>
          {quiz?.message || 'No questions were generated for this selection.'}
        </p>
        <button type="button" className="neu-btn neu-btn-primary" onClick={onExit}>
          Back to Library
        </button>
      </div>
    );
  }

  const total = questions.length;
  const answeredCount = questions.filter((q) => {
    const val = answers[q.id];
    if (typeof val === 'boolean') return true;
    return val !== undefined && val !== null && String(val).trim() !== '';
  }).length;
  const progressPct = Math.round(((currentIndex + 1) / total) * 100);
  const currentAnswer = answers[current.id];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: 820, width: '100%', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <button type="button" className="neu-btn" style={{ padding: '0.5rem 0.9rem', fontSize: '0.85rem' }} onClick={onExit}>
          <ArrowLeft size={16} />
          Exit Quiz
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span className="neu-badge neu-badge-blue">
            {TYPE_LABELS[current.type] || current.type}
          </span>
          <span className="neu-badge neu-badge-emerald">
            {current.difficulty || quiz.difficulty || 'medium'}
          </span>
          {current.topic && (
            <span className="neu-badge" style={{ color: 'var(--text-secondary)' }}>
              {current.topic}
            </span>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="neu-card-sm" style={{ padding: '0.9rem 1.2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.5rem' }}>
          <span>Question {currentIndex + 1} of {total}</span>
          <span style={{ color: 'var(--text-secondary)' }}>{answeredCount} / {total} answered</span>
        </div>
        <div className="neu-inset" style={{ height: 10, borderRadius: 999, overflow: 'hidden', padding: 2 }}>
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              borderRadius: 999,
              background: 'var(--accent-gradient)',
              transition: 'width 0.25s ease',
            }}
          />
        </div>
      </div>

      {/* Question Card */}
      <div className="neu-card-lg" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
          <HelpCircle size={22} color="var(--accent-blue)" style={{ flexShrink: 0, marginTop: 3 }} />
          <h2 style={{ fontSize: '1.15rem', fontWeight: 700, lineHeight: 1.5 }}>
            {current.prompt}
          </h2>
        </div>

        {/* Multiple Choice */}
        {current.type === 'multiple_choice' && Array.isArray(current.choices) && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.75rem' }}>
            {current.choices.map((choice, idx) => {
              const choiceText = typeof choice === 'object' ? choice.text : String(choice);
              const isSelected = currentAnswer === choiceText;
              const letter = String.fromCharCode(65 + idx);
              return (
                <button
                  key={`${current.id}-choice-${idx}`}
                  type="button"
                  className={`neu-card-sm neu-card-interactive ${isSelected ? 'neu-inset' : ''}`}
                  onClick={() => onAnswerChange(current.id, choiceText)}
                  style={{
                    padding: '1rem 1.15rem',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.85rem',
                    cursor: 'pointer',
                    color: 'var(--text-primary)',
                    border: isSelected ? '2px solid var(--accent-blue)' : '1px solid var(--border-subtle)',
                  }}
                >
                  <span
                    className="neu-badge"
                    style={{
                      minWidth: 28,
                      justifyContent: 'center',
                      background: isSelected ? 'var(--accent-blue)' : 'var(--bg-card)',
                      color: isSelected ? '#fff' : 'var(--text-primary)',
                    }}
                  >
                    {letter}
                  </span>
                  <span style={{ fontSize: '0.96rem', fontWeight: 500, lineHeight: 1.4 }}>
                    {choiceText}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* True / False */}
        {current.type === 'true_false' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            {[true, false].map((val) => {
              const isSelected = currentAnswer === val;
              return (
                <button
                  key={String(val)}
                  type="button"
                  className={`neu-card-sm neu-card-interactive ${isSelected ? 'neu-inset' : ''}`}
                  onClick={() => onAnswerChange(current.id, val)}
                  style={{
                    padding: '1.25rem',
                    fontSize: '1.05rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    color: isSelected ? 'var(--accent-blue)' : 'var(--text-primary)',
                    border: isSelected ? '2px solid var(--accent-blue)' : '1px solid var(--border-subtle)',
                  }}
                >
                  {val ? 'True' : 'False'}
                </button>
              );
            })}
          </div>
        )}

        {/* Identification (1-word answer) */}
        {current.type === 'identification' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--accent-blue)' }}>
              Hint: 1-word answer
            </div>
            <input
              type="text"
              className="neu-input"
              placeholder="Type your 1-word answer..."
              aria-label="Identification 1-word answer"
              value={typeof currentAnswer === 'string' ? currentAnswer : ''}
              onChange={(e) => onAnswerChange(current.id, e.target.value)}
            />
          </div>
        )}

        {/* Fill in the Blank */}
        {current.type === 'fill_in_blank' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Enter the missing word for the blank (_____):
            </div>
            <input
              type="text"
              className="neu-input"
              placeholder="Type the missing word..."
              aria-label="Fill in the blank answer"
              value={typeof currentAnswer === 'string' ? currentAnswer : ''}
              onChange={(e) => onAnswerChange(current.id, e.target.value)}
            />
          </div>
        )}

        {/* Problem Solving */}
        {current.type === 'problem_solving' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {current.source?.formula && (
              <div className="neu-inset" style={{ padding: '0.75rem 1rem', fontFamily: 'monospace', fontSize: '0.95rem' }}>
                Formula: {current.source.formula}
              </div>
            )}
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--accent-emerald)' }}>
              Enter numeric value (fractions like 1/2 or decimals supported):
            </div>
            <input
              type="text"
              className="neu-input"
              placeholder="Enter calculated result (e.g. 42 or 0.5)..."
              aria-label="Problem solving numeric answer"
              value={typeof currentAnswer === 'string' ? currentAnswer : ''}
              onChange={(e) => onAnswerChange(current.id, e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
        <button
          type="button"
          className="neu-btn"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
        >
          <ArrowLeft size={16} />
          Previous
        </button>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          {currentIndex < total - 1 ? (
            <button
              type="button"
              className="neu-btn neu-btn-primary"
              onClick={() => setCurrentIndex((i) => Math.min(total - 1, i + 1))}
            >
              Next
              <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              className="neu-btn neu-btn-primary"
              onClick={onSubmit}
            >
              <CheckCircle2 size={16} />
              Submit Quiz
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
