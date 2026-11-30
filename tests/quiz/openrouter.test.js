// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';
import {
  OPENROUTER_API_URL,
  OPENROUTER_MODEL,
  generateQuizWithOpenRouter,
  stripReasoningAndFences,
} from '../../src/quiz/engine/openrouter.js';
import { scoreQuiz } from '../../src/quiz/scoring/index.js';

const SAMPLE_NOTES = `
Computer Architecture
Instruction Set Architecture defines the programmer-visible machine interface.
Cache Memory stores frequently accessed instructions near the processor.
Pipelining overlaps multiple instruction execution stages to improve throughput.
`;

describe('OpenRouter quiz generator (nvidia/nemotron-3-ultra:free)', () => {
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
});
