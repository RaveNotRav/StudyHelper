// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OPENROUTER_API_URL,
  OPENROUTER_BACKUP_MODEL,
  OPENROUTER_MODEL,
  OPENROUTER_MODELS,
  generateQuizWithOpenRouter,
  normalizeOpenRouterQuestions,
  redactSecrets,
  resetOpenRouterGuards,
  stripReasoningAndFences,
} from '../../src/quiz/engine/openrouter.js';
import { scoreQuiz } from '../../src/quiz/scoring/index.js';

const SAMPLE_NOTES = `
Computer Architecture
Instruction Set Architecture defines the programmer-visible machine interface.
Cache Memory stores frequently accessed instructions near the processor.
Pipelining overlaps multiple instruction execution stages to improve throughput.
`;

describe('OpenRouter quiz generator (nvidia/nemotron-3-ultra-550b-a55b:free)', () => {
  beforeEach(() => {
    resetOpenRouterGuards();
  });

  it('strips <think> reasoning blocks and markdown JSON fences cleanly', () => {
    const raw = `<think>Let me analyze the notes carefully and craft 2 questions.</think>
\`\`\`json
{"questions":[{"type":"true_false","prompt":"Pipelining overlaps instruction stages to improve throughput.","answer":true}]}
\`\`\`
`;
    const cleaned = stripReasoningAndFences(raw);
    const parsed = JSON.parse(cleaned);
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.questions[0].answer).toBe(true);
  });

  it('sends expected payload, strips <think> blocks, enforces exact count, and matches scoreQuiz schema', async () => {
    const aiPayload = {
      questions: [
        {
          type: 'multiple_choice',
          prompt: 'Which memory layer stores frequently accessed instructions close to the processor?',
          choices: ['Cache Memory', 'Secondary Disk', 'Optical Drive', 'Tape Archive'],
          answer: 'Cache Memory',
          topic: 'Computer Architecture',
          source: { statement: 'Cache Memory stores frequently accessed instructions near the processor.' },
        },
        {
          type: 'identification',
          prompt: 'What technique overlaps multiple instruction execution stages to boost throughput?',
          answer: 'Pipelining',
          acceptedAnswers: ['Pipelining'],
          topic: 'Computer Architecture',
          source: { statement: 'Pipelining overlaps multiple instruction execution stages to improve throughput.' },
        },
        {
          type: 'fill_in_blank',
          prompt: 'Instruction Set Architecture defines the programmer-visible _____ interface.',
          answer: 'machine',
          topic: 'Computer Architecture',
          source: { statement: 'Instruction Set Architecture defines the programmer-visible machine interface.' },
        },
        {
          type: 'true_false',
          prompt: 'Pipelining overlaps multiple instruction execution stages to improve throughput.',
          answer: true,
          topic: 'Computer Architecture',
          source: { statement: 'Pipelining overlaps multiple instruction execution stages to improve throughput.' },
        },
        {
          // Extra 5th question to verify strict count cap (count: 4)
          type: 'true_false',
          prompt: 'Cache Memory is primarily used for long-term archival backup storage.',
          answer: false,
          topic: 'Computer Architecture',
          source: { statement: 'Cache Memory stores frequently accessed instructions near the processor.' },
        },
      ],
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: `<think>Reasoning about computer architecture...</think>\n\`\`\`json\n${JSON.stringify(aiPayload)}\n\`\`\``,
            },
          },
        ],
      }),
    });

    const quiz = await generateQuizWithOpenRouter(SAMPLE_NOTES, {
      apiKey: 'test-openrouter-key',
      mode: 'mixed',
      count: 4,
      difficulty: 'medium',
      hasMath: false,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(OPENROUTER_API_URL);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-openrouter-key');
    const body = JSON.parse(init.body);
    expect(body.model).toBe(OPENROUTER_MODEL);
    expect(body.messages).toHaveLength(2);

    // Strict count cap enforced (5 returned -> 4 kept)
    expect(quiz.questions).toHaveLength(4);
    expect(quiz.engine).toBe('openrouter');
    expect(quiz.model).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');

    // Fully compatible with scoreQuiz()
    const scored = scoreQuiz(quiz.questions, ['Cache Memory', 'Pipelining', 'machine', true]);
    expect(scored.correct).toBe(4);
    expect(scored.total).toBe(4);
    expect(scored.percentage).toBe(100);
  });

  it('rejects cleanly on 429 rate-limit, network error, or malformed JSON so callers trigger offline fallback', async () => {
    const rateLimitedFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Rate limit exceeded' } }),
    });
    await expect(
      generateQuizWithOpenRouter(SAMPLE_NOTES, {
        apiKey: 'test-key',
        count: 5,
        fetchImpl: rateLimitedFetch,
      }),
    ).rejects.toThrow(/429/);

    const offlineFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(
      generateQuizWithOpenRouter(SAMPLE_NOTES, {
        apiKey: 'test-key',
        count: 5,
        fetchImpl: offlineFetch,
      }),
    ).rejects.toThrow(/Failed to fetch/);

    const badJsonFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'not valid json at all' } }] }),
    });
    await expect(
      generateQuizWithOpenRouter(SAMPLE_NOTES, {
        apiKey: 'test-key',
        count: 5,
        fetchImpl: badJsonFetch,
      }),
    ).rejects.toThrow();
  });

  it('sends exam-grade anti-slop rules and repairs PDF kerning splits in outgoing lesson notes', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    type: 'true_false',
                    prompt: 'A lipid profile measures cholesterol fractions in a fasting blood sample.',
                    answer: true,
                    topic: 'Clinical Chemistry',
                    source: { statement: 'A lipid profile measures cholesterol fractions in a fasting blood sample.' },
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    await generateQuizWithOpenRouter(
      'Clinical Chemistry\nA lipid pro fi le measures cholesterol fractions in a fasting blood sample.',
      {
        apiKey: 'test-key',
        mode: 'true_false',
        count: 1,
        difficulty: 'hard',
        hasMath: false,
        fetchImpl: mockFetch,
      },
    );

    const [, init] = mockFetch.mock.calls[0];
    const body = JSON.parse(init.body);
    const systemPrompt = body.messages[0].content;
    const userPrompt = body.messages[1].content;

    // Prompt rules: grammar, non-vague, parallel distractors, difficulty scaling, grounding/clean answers
    expect(systemPrompt).toMatch(/Natural, Complete Grammar/i);
    expect(systemPrompt).toMatch(/In the context of/i);
    expect(systemPrompt).toMatch(/Which of the following is true\?/i);
    expect(systemPrompt).toMatch(/same domain\/category/i);
    expect(systemPrompt).toMatch(/easy:.*Direct conceptual recall/i);
    expect(systemPrompt).toMatch(/medium:.*Application, purpose, relationships, and mechanisms/i);
    expect(systemPrompt).toMatch(/hard:.*Nuanced comparisons, edge cases, and multi-step reasoning/i);
    expect(systemPrompt).toMatch(/Cause.*Adds.*Controls/i);
    expect(systemPrompt).toMatch(/swap a real concept/i);

    // Incoming PDF kerning split repaired before sending to model
    expect(userPrompt).toContain('lipid profile');
    expect(userPrompt).not.toContain('pro fi le');
  });

  it('filters vague prompts, generic/verb/math identification answers, and outlier MCQs while repairing PDF kerning', () => {
    const rawItems = {
      questions: [
        {
          // Vague prompt -> rejected
          type: 'multiple_choice',
          prompt: 'Which of the following is true?',
          choices: ['Cache Memory', 'Secondary Disk', 'Optical Drive', 'Tape Archive'],
          answer: 'Cache Memory',
        },
        {
          // Generic blocked identification answer -> rejected
          type: 'identification',
          prompt: 'What factor leads to cache misses during cold startup?',
          answer: 'Cause',
        },
        {
          // Action verb identification answer -> rejected
          type: 'identification',
          prompt: 'What operation introduces penalty terms to prevent overfitting?',
          answer: 'Adds',
        },
        {
          // Action verb identification answer -> rejected
          type: 'identification',
          prompt: 'What mechanism regulates instruction issue order inside a CPU?',
          answer: 'Controls',
        },
        {
          // Math-symbol fragment identification answer -> rejected
          type: 'identification',
          prompt: 'What symbol represents the predicted response value in linear regression?',
          answer: 'y^ i',
        },
        {
          // Obvious length-outlier MCQ (1-word option mixed with 10+ word sentences) -> rejected
          type: 'multiple_choice',
          prompt: 'How does pipelining improve processor instruction throughput?',
          choices: [
            'Yes',
            'It overlaps multiple instruction execution stages concurrently so a new instruction completes nearly every cycle.',
            'It replaces volatile cache memory with magnetic archival tape storage to reduce power draw.',
            'It disables branch prediction hardware entirely so every instruction executes sequentially without hazards.',
          ],
          answer: 'Yes',
        },
        {
          // Valid question with broken PDF kerning -> repaired and kept
          type: 'identification',
          prompt: 'Which diagnostic pro fi le evaluates cholesterol and triglyceride levels in fasting blood?',
          answer: 'Lipid pro fi le',
          topic: 'Clinical Chemistry',
          source: { statement: 'A lipid pro fi le evaluates cholesterol and triglyceride levels.' },
        },
      ],
    };

    const result = normalizeOpenRouterQuestions(rawItems, {
      mode: 'mixed',
      count: 10,
      difficulty: 'medium',
      hasMath: false,
    });

    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('identification');
    expect(result[0].prompt).toBe(
      'Which diagnostic profile evaluates cholesterol and triglyceride levels in fasting blood?',
    );
    expect(result[0].answer).toBe('Lipid profile');
    expect(result[0].source.statement).toBe('A lipid profile evaluates cholesterol and triglyceride levels.');
  });

  it('fails over from primary key 429 to backup key on OPENROUTER_MODEL', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({ error: 'Primary key rate limited' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questions: [
                    {
                      type: 'true_false',
                      prompt: 'Cache Memory stores frequently accessed instructions near the processor.',
                      answer: true,
                      topic: 'Computer Architecture',
                    },
                  ],
                }),
              },
            },
          ],
        }),
      });

    const quiz = await generateQuizWithOpenRouter(SAMPLE_NOTES, {
      apiKeys: ['test-primary-key', 'test-backup-key'],
      mode: 'true_false',
      count: 1,
      difficulty: 'medium',
      hasMath: false,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer test-primary-key');
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).model).toBe(OPENROUTER_MODEL);
    expect(mockFetch.mock.calls[1][1].headers.Authorization).toBe('Bearer test-backup-key');
    expect(JSON.parse(mockFetch.mock.calls[1][1].body).model).toBe(OPENROUTER_MODEL);
    expect(quiz.model).toBe(OPENROUTER_MODEL);
    expect(quiz.questions).toHaveLength(1);
  });

  it('fails over to OPENROUTER_BACKUP_MODEL when both keys fail on OPENROUTER_MODEL', async () => {
    expect(OPENROUTER_BACKUP_MODEL).toBe('nvidia/nemotron-3.5-lightning:free');
    expect(OPENROUTER_MODELS).toEqual([OPENROUTER_MODEL, OPENROUTER_BACKUP_MODEL]);

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questions: [
                    {
                      type: 'identification',
                      prompt: 'What technique overlaps multiple instruction execution stages to improve throughput?',
                      answer: 'Pipelining',
                      topic: 'Computer Architecture',
                    },
                  ],
                }),
              },
            },
          ],
        }),
      });

    const quiz = await generateQuizWithOpenRouter(SAMPLE_NOTES, {
      apiKeys: ['test-primary-key', 'test-backup-key'],
      mode: 'identification',
      count: 1,
      difficulty: 'medium',
      hasMath: false,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).model).toBe(OPENROUTER_MODEL);
    expect(JSON.parse(mockFetch.mock.calls[1][1].body).model).toBe(OPENROUTER_MODEL);
    expect(JSON.parse(mockFetch.mock.calls[2][1].body).model).toBe(OPENROUTER_BACKUP_MODEL);
    expect(mockFetch.mock.calls[2][1].headers.Authorization).toBe('Bearer test-primary-key');
    expect(quiz.model).toBe(OPENROUTER_BACKUP_MODEL);
    expect(quiz.questions[0].answer).toBe('Pipelining');
  });

  it('serves identical repeat requests from the LRU cache without duplicate network calls', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    type: 'true_false',
                    prompt: 'Pipelining overlaps multiple instruction execution stages to improve throughput.',
                    answer: true,
                    topic: 'Computer Architecture',
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    const first = await generateQuizWithOpenRouter(SAMPLE_NOTES, {
      apiKey: 'test-primary-key',
      mode: 'true_false',
      count: 1,
      difficulty: 'easy',
      hasMath: false,
      fetchImpl: mockFetch,
    });
    const second = await generateQuizWithOpenRouter(SAMPLE_NOTES, {
      apiKey: 'test-primary-key',
      mode: 'true_false',
      count: 1,
      difficulty: 'easy',
      hasMath: false,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(second.questions).toEqual(first.questions);
    expect(second).not.toBe(first);
  });

  it('blocks the 7th request within 60 seconds when enforceRateGuard is enabled', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    type: 'true_false',
                    prompt: 'Cache Memory stores frequently accessed instructions near the processor.',
                    answer: true,
                    topic: 'Computer Architecture',
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    for (let i = 1; i <= 6; i += 1) {
      await generateQuizWithOpenRouter(`${SAMPLE_NOTES}\nVariant ${i}`, {
        apiKey: 'test-primary-key',
        mode: 'true_false',
        count: 1,
        difficulty: 'medium',
        hasMath: false,
        enforceRateGuard: true,
        fetchImpl: mockFetch,
      });
    }

    expect(mockFetch).toHaveBeenCalledTimes(6);

    await expect(
      generateQuizWithOpenRouter(`${SAMPLE_NOTES}\nVariant 7`, {
        apiKey: 'test-primary-key',
        mode: 'true_false',
        count: 1,
        difficulty: 'medium',
        hasMath: false,
        enforceRateGuard: true,
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(/rate guard/i);

    expect(mockFetch).toHaveBeenCalledTimes(6);
  });

  it('redacts OpenRouter keys and Bearer tokens from error messages', () => {
    const syntheticKey = ['sk-or', 'v1', 'fake1234567890abcdef123456'].join('-');
    const leaked = `Request failed for ${syntheticKey} with Authorization: Bearer ${syntheticKey}`;
    const safe = redactSecrets(leaked);
    expect(safe).not.toContain(syntheticKey);
    expect(safe).not.toContain('Bearer ');
    expect(safe).toContain('[REDACTED]');
  });
});
