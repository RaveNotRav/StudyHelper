import React, { useEffect, useState } from 'react';
import { Loader2, Sparkles, Cpu } from 'lucide-react';

export const INSPIRATIONAL_QUOTES = Object.freeze([
  {
    text: 'The expert in anything was once a beginner.',
    author: 'Helen Hayes',
  },
  {
    text: 'Success is the sum of small efforts, repeated day in and day out.',
    author: 'Robert Collier',
  },
  {
    text: 'Learning never exhausts the mind.',
    author: 'Leonardo da Vinci',
  },
  {
    text: 'An investment in knowledge pays the best interest.',
    author: 'Benjamin Franklin',
  },
  {
    text: 'Live as if you were to die tomorrow. Learn as if you were to live forever.',
    author: 'Mahatma Gandhi',
  },
  {
    text: 'The beautiful thing about learning is that no one can take it away from you.',
    author: 'B.B. King',
  },
  {
    text: 'It does not matter how slowly you go as long as you do not stop.',
    author: 'Confucius',
  },
  {
    text: 'Education is not the learning of facts, but the training of the mind to think.',
    author: 'Albert Einstein',
  },
  {
    text: 'Tell me and I forget. Teach me and I remember. Involve me and I learn.',
    author: 'Benjamin Franklin',
  },
  {
    text: 'The secret of getting ahead is getting started.',
    author: 'Mark Twain',
  },
  {
    text: 'You do not have to be great to start, but you have to start to be great.',
    author: 'Zig Ziglar',
  },
  {
    text: 'Discipline is choosing between what you want now and what you want most.',
    author: 'Abraham Lincoln',
  },
  {
    text: 'Small daily improvements over time lead to stunning results.',
    author: 'Robin Sharma',
  },
  {
    text: 'Knowledge is power. Information is liberating.',
    author: 'Kofi Annan',
  },
  {
    text: 'Strive for progress, not perfection.',
    author: 'Unknown',
  },
  {
    text: 'Every accomplishment starts with the decision to try.',
    author: 'John F. Kennedy',
  },
  {
    text: 'The roots of education are bitter, but the fruit is sweet.',
    author: 'Aristotle',
  },
  {
    text: 'Focus on being productive instead of busy.',
    author: 'Tim Ferriss',
  },
  {
    text: 'A little progress each day adds up to big results.',
    author: 'Satya Nani',
  },
  {
    text: 'Practice makes permanent; deliberate practice makes mastery.',
    author: 'K. Anders Ericsson',
  },
]);

function pickRandomQuoteIndex(excludeIndex = -1) {
  const total = INSPIRATIONAL_QUOTES.length;
  if (total <= 1) return 0;
  let next = Math.floor(Math.random() * total);
  if (next === excludeIndex) {
    next = (next + 1 + Math.floor(Math.random() * (total - 1))) % total;
  }
  return next;
}

/**
 * Centered waiting screen displayed while quiz questions are being generated,
 * cycling through 20 inspirational study quotes above a neumorphic spinner.
 *
 * @param {{
 *   usingAI?: boolean,
 *   count?: number,
 *   difficulty?: string,
 *   docTitle?: string
 * }} props
 */
export function QuizGeneratingView({
  usingAI = false,
  count = 30,
  difficulty = 'medium',
  docTitle = '',
}) {
  const [quoteIndex, setQuoteIndex] = useState(() => pickRandomQuoteIndex());

  useEffect(() => {
    const timer = setInterval(() => {
      setQuoteIndex((prev) => pickRandomQuoteIndex(prev));
    }, 3200);
    return () => clearInterval(timer);
  }, []);

  const quote = INSPIRATIONAL_QUOTES[quoteIndex] || INSPIRATIONAL_QUOTES[0];

  return (
    <div
      data-testid="quiz-generating-view"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 1,
        minHeight: 'calc(100vh - 160px)',
        padding: '1.5rem 1rem',
      }}
    >
      <style>{`
        @keyframes studySpinnerRotate {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes studyQuoteFade {
          0% { opacity: 0; transform: translateY(6px); }
          15% { opacity: 1; transform: translateY(0); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .study-generating-spinner {
          animation: studySpinnerRotate 1.1s linear infinite;
        }
        .study-generating-quote {
          animation: studyQuoteFade 0.55s ease-out both;
        }
        @media (prefers-reduced-motion: reduce) {
          .study-generating-spinner,
          .study-generating-quote {
            animation: none !important;
          }
        }
      `}</style>

      <section
        className="neu-card-lg"
        aria-busy="true"
        style={{
          width: '100%',
          maxWidth: 600,
          padding: '2.75rem 2.25rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '1.75rem',
        }}
      >
        {/* Upper Section: Flashing Inspirational Study Quote */}
        <div
          role="status"
          aria-live="polite"
          style={{
            minHeight: 108,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.55rem',
            maxWidth: '48ch',
          }}
        >
          <blockquote
            key={quoteIndex}
            className="study-generating-quote"
            style={{
              margin: 0,
              fontSize: '1.16rem',
              fontWeight: 600,
              lineHeight: 1.55,
              color: 'var(--text-primary)',
              letterSpacing: '-0.15px',
            }}
          >
            &ldquo;{quote.text}&rdquo;
          </blockquote>
          <cite
            key={`author-${quoteIndex}`}
            className="study-generating-quote"
            style={{
              fontStyle: 'normal',
              fontSize: '0.86rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
            }}
          >
            — {quote.author}
          </cite>
        </div>

        {/* Center Section: Centered Buffer / Spinner */}
        <div
          className="neu-inset"
          data-testid="quiz-generating-spinner"
          style={{
            width: 78,
            height: 78,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent-blue)',
          }}
        >
          <Loader2 size={34} className="study-generating-spinner" aria-hidden="true" />
        </div>

        {/* Status Text & Engine Pill */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
          <h2 style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Crafting your quiz questions...
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <span className={`neu-badge ${usingAI ? 'neu-badge-blue' : 'neu-badge-emerald'}`}>
              {usingAI ? <Sparkles size={12} /> : <Cpu size={12} />}
              {usingAI ? 'Powered by AI' : 'Offline Engine'}
            </span>
            <span className="neu-badge" style={{ color: 'var(--text-secondary)' }}>
              {count} Questions · {difficulty}
            </span>
          </div>
          {docTitle && (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', maxWidth: '44ch' }}>
              {docTitle}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
