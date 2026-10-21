import { describe, expect, it } from 'vitest';
import {
  normalizeAnswer,
  compareAnswers,
  getExpectedAnswer,
  calculatePercentage,
  scoreEnumeration,
  scoreQuiz,
  splitEnumerationResponse,
  isAnswerCorrect,
} from '../../src/quiz/scoring/index.js';

describe('empty answers', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty string', ''],
    ['spaces', '   '],
    ['tabs and newlines', '\t\n  '],
  ])('marks %s as wrong', (_label, response) => {
    expect(compareAnswers('cat', response)).toMatchObject({
      correct: false,
      match: 'wrong',
    });
  });

  it('marks empty answers wrong inside scoreQuiz', () => {
    const result = scoreQuiz(
      [
        { id: 'q1', answer: 'cat' },
        { id: 'q2', answer: 'photosynthesis' },
      ],
      [null, '   '],
    );

    expect(result).toMatchObject({ correct: 0, total: 2, percentage: 0 });
  });
});

describe('exact matching', () => {
  it('treats case differences as exact', () => {
    expect(compareAnswers('Cell Membrane', 'cell membrane')).toMatchObject({
      correct: true,
      match: 'exact',
      distance: 0,
    });
  });

  it('treats extra space differences as exact', () => {
    expect(compareAnswers('  Cell   Membrane ', ' cell membrane  ')).toMatchObject({
      correct: true,
      match: 'exact',
      distance: 0,
      expected: 'cell membrane',
      received: 'cell membrane',
    });
  });

  it('normalizes tabs and newlines', () => {
    expect(normalizeAnswer('  Cell \t\n Membrane  ')).toBe('cell membrane');
    expect(normalizeAnswer(null)).toBe('');
  });

  it('compares boolean answers', () => {
    expect(compareAnswers(true, ' TRUE ')).toMatchObject({ correct: true, match: 'exact' });
    expect(compareAnswers(false, 'false')).toMatchObject({ correct: true, match: 'exact' });
    expect(compareAnswers(true, false)).toMatchObject({ correct: false, match: 'wrong' });
  });
});

describe('short answer matching', () => {
  it('requires exact matches for answers of four characters or fewer', () => {
    expect(compareAnswers('cat', 'bat')).toMatchObject({ correct: false, match: 'wrong' });
    expect(compareAnswers('four', 'foul')).toMatchObject({ correct: false, match: 'wrong' });
    expect(compareAnswers('cat', 'Cat')).toMatchObject({ correct: true, match: 'exact' });
  });
});

describe('long answer matching', () => {
  it('accepts one typo as close', () => {
    expect(compareAnswers('photosynthesis', 'photosyntesis')).toMatchObject({
      correct: true,
      match: 'close',
      distance: 1,
    });
  });

  it('accepts one adjacent transposition as close', () => {
    expect(compareAnswers('receive', 'recieve')).toMatchObject({
      correct: true,
      match: 'close',
      distance: 1,
    });
  });

  it('rejects two typos', () => {
    expect(compareAnswers('photosynthesis', 'photosynthes')).toMatchObject({
      correct: false,
      match: 'wrong',
      distance: 2,
    });
  });

  it('does not apply fuzzy matching to numeric answers', () => {
    expect(compareAnswers('100000', '100001')).toMatchObject({
      correct: false,
      match: 'wrong',
    });
  });
});

describe('calculatePercentage', () => {
  it('returns whole-number percentages', () => {
    expect(calculatePercentage(0, 10)).toBe(0);
    expect(calculatePercentage(7, 10)).toBe(70);
    expect(calculatePercentage(10, 10)).toBe(100);
  });

  it('returns zero instead of NaN when there are no questions', () => {
    const percentage = calculatePercentage(0, 0);

    expect(percentage).toBe(0);
    expect(Number.isNaN(percentage)).toBe(false);
  });

  it('rounds and clamps out-of-range counts', () => {
    expect(calculatePercentage(2, 3)).toBe(67);
    expect(calculatePercentage(11, 10)).toBe(100);
    expect(calculatePercentage(-1, 10)).toBe(0);
    expect(calculatePercentage(1, -10)).toBe(0);
  });
});

describe('scoreQuiz', () => {
  it('scores exact, close, and wrong answers', () => {
    const result = scoreQuiz(
      [
        { id: 'q1', type: 'identification', answer: 'cat' },
        { id: 'q2', type: 'fill_in_blank', answer: 'photosynthesis' },
        { id: 'q3', type: 'true_false', answer: true },
        { id: 'q4', type: 'identification', answer: 'mitochondria' },
      ],
      ['cat', 'photosyntesis', true, '   '],
    );

    expect(result.correct).toBe(3);
    expect(result.total).toBe(4);
    expect(result.percentage).toBe(75);
    expect(result.results.map((item) => item.match)).toEqual([
      'exact',
      'close',
      'exact',
      'wrong',
    ]);
  });

  it('accepts answers keyed by question id', () => {
    const result = scoreQuiz(
      [
        { id: 'q1', answer: 'cat' },
        { id: 'q2', answer: 'photosynthesis' },
      ],
      { q1: 'bat', q2: 'photosyntesis' },
    );

    expect(result).toMatchObject({ correct: 1, total: 2, percentage: 50 });
  });

  it('returns a safe zero score for no questions', () => {
    expect(scoreQuiz([], [])).toEqual({
      correct: 0,
      total: 0,
      score: 0,
      maxScore: 0,
      percentage: 0,
      results: [],
    });
  });

  it('falls back to correctAnswer and multiple-choice text', () => {
    const result = scoreQuiz(
      [
        {
          id: 'q1',
          type: 'multiple_choice',
          choices: [
            { id: 'a', text: 'Mitochondria' },
            { id: 'b', text: 'Nucleus' },
          ],
          correct_choice_id: 'a',
        },
        { id: 'q2', correctAnswer: 'photosynthesis' },
      ],
      ['mitochondria', 'photosyntesis'],
    );

    expect(result).toMatchObject({ correct: 2, percentage: 100 });
    expect(result.results.map((item) => item.match)).toEqual(['exact', 'close']);
  });

  it('exposes a boolean helper for the UI', () => {
    expect(isAnswerCorrect({ answer: 'photosynthesis' }, 'photosyntesis')).toBe(true);
    expect(isAnswerCorrect({ answer: 'cat' }, 'bat')).toBe(false);
  });
});

describe('getExpectedAnswer', () => {
  it('handles missing questions and answers', () => {
    expect(getExpectedAnswer(null)).toBeUndefined();
    expect(getExpectedAnswer(undefined)).toBeUndefined();
    expect(getExpectedAnswer({})).toBeUndefined();
  });

  it('prefers answer over correctAnswer', () => {
    expect(getExpectedAnswer({ answer: 'first', correctAnswer: 'second' })).toBe('first');
    expect(getExpectedAnswer({ correctAnswer: 'second' })).toBe('second');
  });
});

describe('accepted answers', () => {
  it('accepts any listed full form or acronym', () => {
    const accepted = ['Model-View-Controller (MVC)', 'MVC', 'Model View Controller'];

    expect(compareAnswers(accepted, 'mvc')).toMatchObject({ correct: true });
    expect(compareAnswers(accepted, 'Model View Controller')).toMatchObject({ correct: true });
    expect(compareAnswers(accepted, 'model-view-controller')).toMatchObject({ correct: true });
  });

  it('accepts the reference interview answer in singular, plural, and reordered forms', () => {
    expect(compareAnswers('Closed and Open Interview', 'Closed interviews and open interviews')).toMatchObject({
      correct: true,
    });
    expect(compareAnswers('Closed and Open Interview', 'Open and Closed Interview')).toMatchObject({
      correct: true,
    });
  });
});

describe('enumeration scoring', () => {
  const question = {
    id: 'q-enum',
    type: 'enumeration',
    answers: ['Closed', 'Open', 'Structured'],
    acceptedAnswers: [
      ['Closed', 'closed'],
      ['Open', 'open'],
      ['Structured', 'structured'],
    ],
    items: [
      { answer: 'Closed', acceptedAnswers: ['Closed', 'closed'] },
      { answer: 'Open', acceptedAnswers: ['Open', 'open'] },
      { answer: 'Structured', acceptedAnswers: ['Structured', 'structured'] },
    ],
  };

  it('splits comma, semicolon, newline, and and-separated responses', () => {
    expect(splitEnumerationResponse('closed, open; structured')).toEqual([
      'closed',
      'open',
      'structured',
    ]);
    expect(splitEnumerationResponse('closed and open and structured', 3)).toEqual([
      'closed',
      'open',
      'structured',
    ]);
  });

  it('awards partial credit and is order-insensitive', () => {
    const partial = scoreEnumeration(question, 'open, closed');
    expect(partial).toMatchObject({
      correct: false,
      match: 'close',
      earned: 2 / 3,
      matched: ['Closed', 'Open'],
      missing: ['Structured'],
    });

    const full = scoreEnumeration(question, 'structured, closed, open');
    expect(full).toMatchObject({
      correct: true,
      match: 'exact',
      earned: 1,
      missing: [],
      extra: [],
    });
  });

  it('reports partial credit through scoreQuiz', () => {
    const result = scoreQuiz([question], ['closed, open']);

    expect(result.correct).toBe(0);
    expect(result.score).toBeCloseTo(2 / 3);
    expect(result.maxScore).toBe(1);
    expect(result.percentage).toBe(67);
    expect(result.results[0]).toMatchObject({ earned: 2 / 3, correct: false, match: 'close' });
  });

  it('marks an empty enumeration response wrong', () => {
    expect(scoreEnumeration(question, '')).toMatchObject({
      correct: false,
      match: 'wrong',
      earned: 0,
    });
  });
});
