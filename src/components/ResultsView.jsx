import React from 'react';
import { Award, BookOpen, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';

const TYPE_LABELS = {
  multiple_choice: 'Multiple Choice',
  true_false: 'True / False',
  identification: 'Identification',
  fill_in_blank: 'Fill in the Blank',
  problem_solving: 'Problem Solving',
};

/**
 * Results & Review Screen showing overall score, type breakdown,
 * and per-question lesson-grounded review with source attribution.
 *
 * @param {{
 *   quiz: { questions: Array<object>, difficulty: string, mode: string },
 *   scored: { correct: number, total: number, percentage: number, results: Array<object> },
 *   onBackToLibrary: () => void,
 *   onRetryQuiz: () => void
 * }} props
 */
export function ResultsView({ quiz, scored, onBackToLibrary, onRetryQuiz }) {
  const questions = quiz?.questions ?? [];
  const results = scored?.results ?? [];

  // Build breakdown by question type
  const breakdownMap = new Map();
  questions.forEach((q, idx) => {
    const r = results[idx];
    const entry = breakdownMap.get(q.type) || { type: q.type, correct: 0, total: 0 };
    entry.total += 1;
    if (r?.correct) entry.correct += 1;
    breakdownMap.set(q.type, entry);
  });

  const breakdown = [...breakdownMap.values()];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 920, width: '100%', margin: '0 auto' }}>
      {/* Score Summary Card */}
      <section className="neu-card-lg" style={{ padding: '2rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
        <div
          className="neu-inset"
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: scored.percentage >= 70 ? 'var(--accent-emerald)' : 'var(--accent-amber)',
          }}
        >
          <Award size={32} />
        </div>
        <h2 style={{ fontSize: '1.65rem', fontWeight: 800 }}>
          {scored.percentage}% Score ({scored.correct} / {scored.total})
        </h2>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span className="neu-badge neu-badge-blue">Mode: {quiz.mode}</span>
          <span className="neu-badge neu-badge-emerald">Difficulty: {quiz.difficulty}</span>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button type="button" className="neu-btn" onClick={onBackToLibrary}>
            <BookOpen size={16} />
            Back to Library
          </button>
          <button type="button" className="neu-btn neu-btn-primary" onClick={onRetryQuiz}>
            <RotateCcw size={16} />
            New Quiz
          </button>
        </div>
      </section>

      {/* Type Breakdown */}
      <section className="neu-card" style={{ padding: '1.25rem' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.85rem' }}>
          Breakdown by Question Type
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
          {breakdown.map((item) => (
            <div key={item.type} className="neu-inset" style={{ padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                {TYPE_LABELS[item.type] || item.type}
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: '0.2rem' }}>
                {item.correct} / {item.total}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Per-Question Review */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Question Review</h3>
        {questions.map((q, idx) => {
          const res = results[idx] || {};
          const isCorrect = Boolean(res.correct);
          const userVal =
            res.response === true
              ? 'True'
              : res.response === false
                ? 'False'
                : String(res.response ?? '').trim() || '(No answer)';
          const expectedVal =
            q.answer === true ? 'True' : q.answer === false ? 'False' : String(q.answer ?? '');

          const sourceSpanText =
            q.sourceSpan ||
            (q.source?.page ? `Page ${q.source.page}` : q.source?.slide ? `Slide ${q.source.slide}` : null) ||
            (q.source?.topic ? `Topic: ${q.source.topic}` : q.topic ? `Topic: ${q.topic}` : 'Lesson Source');

          return (
            <article key={q.id || idx} className="neu-card-sm" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {isCorrect ? (
                    <CheckCircle2 size={18} color="var(--accent-emerald)" />
                  ) : (
                    <XCircle size={18} color="var(--accent-rose)" />
                  )}
                  <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    Question {idx + 1} · {TYPE_LABELS[q.type] || q.type}
                  </span>
                </div>
                <span className="neu-badge" style={{ color: 'var(--text-secondary)' }}>
                  {sourceSpanText}
                </span>
              </div>

              <p style={{ fontWeight: 600, fontSize: '0.96rem', lineHeight: 1.4 }}>{q.prompt}</p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem', fontSize: '0.86rem' }}>
                <div className="neu-inset" style={{ padding: '0.6rem 0.85rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Your Answer: </span>
                  <strong style={{ color: isCorrect ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                    {userVal}
                  </strong>
                </div>
                <div className="neu-inset" style={{ padding: '0.6rem 0.85rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Expected Answer: </span>
                  <strong style={{ color: 'var(--accent-emerald)' }}>{expectedVal}</strong>
                </div>
              </div>

              {(q.source?.statement || q.source?.formula) && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Source: {q.source.formula || q.source.statement}
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
