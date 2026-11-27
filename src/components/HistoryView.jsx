import React from 'react';
import { Award, Calendar, History } from 'lucide-react';
import { formatDateTime } from '../lib/format.js';

/**
 * Quiz History View displaying saved past attempts from IndexedDB.
 *
 * @param {{
 *   history: Array<object>,
 *   documents: Array<object>
 * }} props
 */
export function HistoryView({ history, documents }) {
  const docTitleById = new Map(documents.map((d) => [d.id, d.title]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: 920, width: '100%', margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <History size={22} color="var(--accent-blue)" />
        <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
          Quiz History ({history.length})
        </h2>
      </div>

      {history.length === 0 ? (
        <div className="neu-card-sm neu-inset" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          No completed quizzes yet. Finish a quiz from your Library to see your history here.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {history.map((item) => {
            const title = item.docTitle || docTitleById.get(item.docId) || 'Study Quiz';
            return (
              <article
                key={item.id}
                className="neu-card-sm"
                style={{
                  padding: '1.15rem 1.35rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>{title}</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    <span className="neu-badge neu-badge-blue">{item.mode || item.quizType}</span>
                    {item.difficulty && (
                      <span className="neu-badge neu-badge-emerald">{item.difficulty}</span>
                    )}
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Calendar size={13} />
                      {formatDateTime(item.createdDate)}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <Award size={20} color="var(--accent-emerald)" />
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>{item.percentage}%</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {item.score} / {item.maxScore}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
