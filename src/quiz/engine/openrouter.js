/**
 * Lightweight built-in OpenRouter REST quiz generator (native fetch, zero SDK bloat).
 * Supports multi-key x multi-model failover (`nvidia/nemotron-3-ultra-550b-a55b:free` ->
 * `nvidia/nemotron-3.5-lightning:free`), LRU caching, in-flight deduplication,
 * sliding-window rate guarding, and strict secret redaction.
 */

import { ACTION_VERB_START, BLOCKED_TERMS, MATH_SYMBOL_FRAGMENT } from '../extraction/definitions.js';
import { detectQuantitativeLesson, fixPdfKerning } from '../extraction/index.js';

export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b:free';
export const OPENROUTER_BACKUP_MODEL = 'nvidia/nemotron-3.5-lightning:free';
export const OPENROUTER_MODELS = [OPENROUTER_MODEL, OPENROUTER_BACKUP_MODEL];

const ALLOWED_TYPES = new Set([
  'multiple_choice',
  'identification',
  'fill_in_blank',
  'true_false',
  'problem_solving',
]);

const MAX_LESSON_CHARS = 28000;
const REQUEST_TIMEOUT_MS = 45000;
const MAX_CACHE_ENTRIES = 20;
const MAX_REQUESTS_PER_MINUTE = 6;
const WINDOW_MS = 60000;

const responseCache = new Map();
const inFlightRequests = new Map();
let requestTimestamps = [];

const VAGUE_PROMPT_PATTERN =
  /^(?:which\s+of\s+the\s+following(?:\s+(?:statements?|options?|choices?))?\s+(?:is|are)\s+(?:true|false|correct|incorrect|accurate|inaccurate)(?:\s+about\s+(?:it|this|that|them))?\s*\??$|what\s+(?:is|are)\s+(?:it|this|that|they|these|those)\s*\??$)/iu;

const DIFFICULTY_GUIDANCE = {
  easy: 'Direct conceptual recall of explicitly stated definitions, terms, and core facts.',
  medium: 'Application, purpose, relationships, and how mechanisms work.',
  hard: 'Nuanced comparisons, edge cases, and multi-step reasoning grounded in the notes.',
};

/**
 * Redact OpenRouter API keys and Bearer tokens from error/log strings.
 *
 * @param {unknown} message
 * @returns {string}
 */
export function redactSecrets(message) {
  return String(message ?? '')
    .replace(/sk-or-v1-[A-Za-z0-9_-]+/gu, '[REDACTED]')
    .replace(/Bearer\s+\S+/giu, '[REDACTED]');
}

/**
 * Reset in-memory LRU cache, in-flight map, and rate-guard window (primarily for unit tests).
 */
export function resetOpenRouterGuards() {
  responseCache.clear();
  inFlightRequests.clear();
  requestTimestamps = [];
}

/**
 * Read Vite-injected primary and backup OpenRouter API keys (deduplicated, non-empty).
 *
 * @returns {string[]}
 */
export function getConfiguredOpenRouterKeys() {
  try {
    const env = import.meta.env;
    const rawKeys = [env?.VITE_OPENROUTER_API_KEY, env?.VITE_OPENROUTER_BACKUP_API_KEY];
    return [
      ...new Set(
        rawKeys
          .filter((value) => typeof value === 'string')
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    ];
  } catch {
    return [];
  }
}

/**
 * Read the primary Vite-injected OpenRouter API key without failing in plain Node ESM.
 *
 * @returns {string}
 */
export function getConfiguredOpenRouterKey() {
  return getConfiguredOpenRouterKeys()[0] || '';
}

/**
 * Fast deterministic FNV-1a 32-bit hash for LRU cache keying.
 *
 * @param {string} input
 * @returns {string}
 */
function hashCacheKey(input) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${input.length}:${(hash >>> 0).toString(16)}`;
}

/**
 * Shallow-clone a cached quiz payload so callers cannot mutate shared cache state.
 *
 * @param {object} quiz
 * @returns {object}
 */
function cloneQuizResult(quiz) {
  return {
    ...quiz,
    questions: quiz.questions.map((q) => ({ ...q })),
  };
}

function getCachedQuiz(cacheKey) {
  if (!responseCache.has(cacheKey)) {
    return null;
  }
  const value = responseCache.get(cacheKey);
  responseCache.delete(cacheKey);
  responseCache.set(cacheKey, value);
  return cloneQuizResult(value);
}

function setCachedQuiz(cacheKey, value) {
  if (responseCache.has(cacheKey)) {
    responseCache.delete(cacheKey);
  } else if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, cloneQuizResult(value));
}

/**
 * Strip `<think>...</think>` reasoning blocks and markdown fences before JSON.parse().
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function stripReasoningAndFences(raw) {
  let text = String(raw ?? '')
    .replace(/<think>[\s\S]*?<\/think>/giu, '')
    .replace(/<think>[\s\S]*$/giu, '')
    .trim();

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/iu);
  if (fenced && fenced[1]) {
    text = fenced[1].trim();
  }

  const firstObj = text.indexOf('{');
  const firstArr = text.indexOf('[');
  let start = -1;
  let end = -1;

  if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
    start = firstArr;
    end = text.lastIndexOf(']');
  } else if (firstObj !== -1) {
    start = firstObj;
    end = text.lastIndexOf('}');
  }

  if (start !== -1 && end > start) {
    return text.slice(start, end + 1).trim();
  }

  return text;
}

/**
 * Normalize and validate parsed OpenRouter items into QuizRunner + scoreQuiz schema.
 *
 * @param {unknown} rawItems
 * @param {{ mode: string, count: number, difficulty: string, hasMath: boolean }} opts
 * @returns {Array<object>}
 */
export function normalizeOpenRouterQuestions(rawItems, { mode, count, difficulty, hasMath }) {
  const list = Array.isArray(rawItems)
    ? rawItems
    : Array.isArray(rawItems?.questions)
      ? rawItems.questions
      : [];

  const normalized = [];
  const seenPrompts = new Set();

  for (let i = 0; i < list.length && normalized.length < count; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;

    const rawType = String(item.type ?? '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/gu, '_');
    const type = mode !== 'mixed' ? mode : rawType;
    if (!ALLOWED_TYPES.has(type)) continue;
    if (type === 'problem_solving' && !hasMath) continue;
    if (mode !== 'mixed' && rawType && rawType !== mode) continue;

    let prompt = fixPdfKerning(
      String(item.prompt || item.statement || '')
        .replace(/<think>[\s\S]*?<\/think>/giu, '')
        .replace(/\s+/gu, ' ')
        .trim(),
    );
    if (!prompt || prompt.split(/\s+/u).length < 5) continue;
    if (VAGUE_PROMPT_PATTERN.test(prompt)) continue;

    const promptKey = prompt.toLowerCase();
    if (seenPrompts.has(promptKey)) continue;

    const topic = fixPdfKerning(String(item.topic || item.source?.topic || 'General').trim()) || 'General';
    const sourceStatement = fixPdfKerning(
      String(item.source?.statement || item.sourceQuote || item.statement || '').trim(),
    );
    const sourceSpan = fixPdfKerning(String(item.sourceSpan || `Topic: ${topic}`).trim());
    const base = {
      id: `ai_${type}_${normalized.length + 1}`,
      type,
      prompt,
      difficulty,
      topic,
      sourceSpan,
      source: {
        term: fixPdfKerning(String(item.source?.term || '').trim()),
        definition: fixPdfKerning(String(item.source?.definition || '').trim()),
        statement: sourceStatement,
        formula: String(item.source?.formula || item.formula || '').trim(),
        topic,
      },
    };

    if (type === 'multiple_choice') {
      const rawChoices = Array.isArray(item.choices) ? item.choices : item.options;
      if (!Array.isArray(rawChoices)) continue;
      const choices = rawChoices
        .map((c) => (typeof c === 'object' && c !== null ? String(c.text ?? c.value ?? '') : String(c ?? '')))
        .map((c) => fixPdfKerning(c.replace(/\s+/gu, ' ').trim()))
        .filter(Boolean);
      const uniqueChoices = [];
      const seenChoice = new Set();
      for (const c of choices) {
        const k = c.toLowerCase();
        if (!seenChoice.has(k)) {
          seenChoice.add(k);
          uniqueChoices.push(c);
        }
      }
      if (uniqueChoices.length !== 4) continue;

      const wordCounts = uniqueChoices.map((c) => c.split(/\s+/u).length);
      if (Math.min(...wordCounts) === 1 && Math.max(...wordCounts) >= 10) continue;

      const rawAns = fixPdfKerning(String(item.answer ?? '').replace(/\s+/gu, ' ').trim());
      const matchedChoice = uniqueChoices.find((c) => c.toLowerCase() === rawAns.toLowerCase());
      if (!matchedChoice) continue;

      seenPrompts.add(promptKey);
      normalized.push({
        ...base,
        choices: uniqueChoices,
        answer: matchedChoice,
      });
      continue;
    }

    if (type === 'true_false') {
      let boolAns = null;
      if (typeof item.answer === 'boolean') {
        boolAns = item.answer;
      } else if (typeof item.answer === 'string') {
        const low = item.answer.trim().toLowerCase();
        if (low === 'true') boolAns = true;
        else if (low === 'false') boolAns = false;
      }
      if (boolAns === null) continue;
      if (/\?\s*$/u.test(prompt)) continue;

      seenPrompts.add(promptKey);
      normalized.push({
        ...base,
        statement: prompt,
        answer: boolAns,
      });
      continue;
    }

    if (type === 'fill_in_blank') {
      prompt = prompt.replace(/_{3,}/gu, '_____');
      if (!prompt.includes('_____')) continue;
      const ans = fixPdfKerning(String(item.answer ?? '').replace(/[.;,!?]+$/u, '').trim());
      if (!ans || prompt.toLowerCase().includes(ans.toLowerCase())) continue;

      const aliases = Array.isArray(item.acceptedAnswers)
        ? item.acceptedAnswers.map((a) => fixPdfKerning(String(a ?? '').trim())).filter(Boolean)
        : [];
      const acceptedAnswers = [...new Set([ans, ...aliases])];

      seenPrompts.add(promptKey);
      normalized.push({
        ...base,
        prompt,
        answer: ans,
        acceptedAnswers,
      });
      continue;
    }

    if (type === 'identification') {
      const ans = fixPdfKerning(String(item.answer ?? '').replace(/[.;,!?]+$/u, '').trim());
      if (
        !ans ||
        BLOCKED_TERMS.has(ans.toLowerCase()) ||
        ACTION_VERB_START.test(ans) ||
        MATH_SYMBOL_FRAGMENT.test(ans) ||
        prompt.toLowerCase().includes(ans.toLowerCase())
      ) {
        continue;
      }
      const aliases = Array.isArray(item.acceptedAnswers)
        ? item.acceptedAnswers.map((a) => fixPdfKerning(String(a ?? '').trim())).filter(Boolean)
        : [];
      const acceptedAnswers = [...new Set([ans, ...aliases])];

      seenPrompts.add(promptKey);
      normalized.push({
        ...base,
        answer: ans,
        acceptedAnswers,
      });
      continue;
    }

    if (type === 'problem_solving') {
      const ans = String(item.answer ?? '').trim();
      if (!ans) continue;
      seenPrompts.add(promptKey);
      normalized.push({
        ...base,
        answer: ans,
        acceptedAnswers: [ans],
      });
    }
  }

  return normalized.slice(0, count);
}

/**
 * Build strict system + user prompt enforcing exam-grade quality, schema, grounding, and exact count.
 */
function buildMessages(lessonText, { mode, count, difficulty, hasMath }) {
  const allowedList =
    mode === 'mixed'
      ? hasMath
        ? 'multiple_choice, identification, fill_in_blank, true_false, problem_solving (balanced mix)'
        : 'multiple_choice, identification, fill_in_blank, true_false (balanced mix, ZERO problem_solving)'
      : `${mode} ONLY`;

  const difficultyTarget = DIFFICULTY_GUIDANCE[difficulty] || DIFFICULTY_GUIDANCE.medium;

  const systemPrompt = [
    'You are a strict college-level academic exam author for StudyHelper.',
    'Output ONLY a valid JSON object matching {"questions": [...]} with no prose or markdown.',
    `Generate EXACTLY ${count} distinct questions at "${difficulty}" difficulty.`,
    `Allowed question type(s): ${allowedList}.`,
    'Exam-Quality & Anti-Slop Rules (MANDATORY):',
    '1. Natural, Complete Grammar: Write every question as a complete, self-contained, grammatically correct sentence. Never copy raw slide fragments, bullet headers, or broken PDF kerning (repair splits like "pro fi le" -> "profile"). Avoid awkward prefixes like "In the context of <fragment>..." when the concept can be stated naturally.',
    '2. Non-Vague, Specific Questions: Give enough concrete context so a student who studied the lesson knows exactly what is being asked without guessing. Never write vague prompts like "Which of the following is true?" or "What is it?".',
    '3. Plausible, Non-Obvious MCQ Distractors: All 4 multiple_choice options must belong to the same domain/category, share similar grammatical structure and word length, and be plausible distractors (no joke options, no single-word option mixed with full-sentence options, no obvious length giveaways).',
    `4. Difficulty Scaling (target: ${difficulty} — ${difficultyTarget}):`,
    '   - easy: Direct conceptual recall.',
    '   - medium: Application, purpose, relationships, and mechanisms.',
    '   - hard: Nuanced comparisons, edge cases, and multi-step reasoning.',
    '5. Strict Grounding & Clean Answers: Strictly grounded in the provided lesson text ONLY (zero external trivia, zero answer leaks inside prompts). Identification answers must be concise canonical terms or acronyms — NEVER generic nouns or action verbs like "Cause", "Adds", or "Controls". For false true_false statements, swap a real concept or attribute from the lesson — NEVER insert lazy "not" negation.',
    'Schema per question:',
    '- multiple_choice: {"type":"multiple_choice","prompt":"...","choices":["opt1","opt2","opt3","opt4"],"answer":"exact matching choice","topic":"...","source":{"statement":"exact supporting quote"}}',
    '- identification: {"type":"identification","prompt":"...","answer":"concise canonical term","acceptedAnswers":["..."],"topic":"...","source":{"statement":"..."}}',
    '- fill_in_blank: {"type":"fill_in_blank","prompt":"Complete sentence with _____ blank.","answer":"missing word","acceptedAnswers":["..."],"topic":"...","source":{"statement":"..."}}',
    '- true_false: {"type":"true_false","prompt":"Declarative statement.","answer":true,"topic":"...","source":{"statement":"..."}}',
    hasMath
      ? '- problem_solving: {"type":"problem_solving","prompt":"Word problem using lesson formula...","answer":"numeric value","topic":"...","source":{"formula":"...","statement":"..."}}'
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const clippedLesson = fixPdfKerning(String(lessonText ?? '').trim()).slice(0, MAX_LESSON_CHARS);

  return [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `Create exactly ${count} ${difficulty} questions (${allowedList}) from these lesson notes:\n\n${clippedLesson}`,
    },
  ];
}

/**
 * Generate a quiz via OpenRouter with multi-key x multi-model failover,
 * LRU response caching, in-flight deduplication, and sliding-window rate guarding.
 *
 * @param {string} lessonText
 * @param {{
 *   apiKey?: string,
 *   apiKeys?: string[],
 *   models?: string[],
 *   mode?: string,
 *   count?: number,
 *   difficulty?: 'easy' | 'medium' | 'hard',
 *   hasMath?: boolean,
 *   bypassCache?: boolean,
 *   enforceRateGuard?: boolean,
 *   fetchImpl?: typeof fetch,
 *   signal?: AbortSignal
 * }} [options]
 * @returns {Promise<{
 *   mode: string,
 *   requestedCount: number,
 *   difficulty: string,
 *   questions: object[],
 *   totalValidQuestions: number,
 *   engine: 'openrouter',
 *   model: string,
 *   message: string
 * }>}
 */
export async function generateQuizWithOpenRouter(lessonText, options = {}) {
  let apiKeys;
  if (Array.isArray(options.apiKeys)) {
    apiKeys = [...new Set(options.apiKeys.map((k) => String(k ?? '').trim()).filter(Boolean))];
  } else if (typeof options.apiKey === 'string') {
    apiKeys = [options.apiKey.trim()].filter(Boolean);
  } else {
    apiKeys = getConfiguredOpenRouterKeys();
  }

  if (apiKeys.length === 0) {
    throw new Error('OpenRouter API key is not configured.');
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const text = String(lessonText ?? '').trim();
  if (!text) {
    throw new Error('Lesson text is empty.');
  }

  const mode = options.mode || 'mixed';
  const count = Math.max(1, Number.isInteger(options.count) ? options.count : 30);
  const difficulty =
    options.difficulty === 'easy' || options.difficulty === 'hard'
      ? options.difficulty
      : 'medium';
  const hasMath =
    typeof options.hasMath === 'boolean' ? options.hasMath : detectQuantitativeLesson(text);

  const models =
    Array.isArray(options.models) && options.models.length > 0
      ? options.models.map((m) => String(m ?? '').trim()).filter(Boolean)
      : OPENROUTER_MODELS;
  if (models.length === 0) {
    throw new Error('No OpenRouter models configured.');
  }

  const bypassCache = options.bypassCache === true;
  const cacheKey = hashCacheKey(`${text}::${mode}::${count}::${difficulty}::${hasMath}`);

  if (!bypassCache) {
    const cached = getCachedQuiz(cacheKey);
    if (cached) {
      return cached;
    }
    const pending = inFlightRequests.get(cacheKey);
    if (pending) {
      return cloneQuizResult(await pending);
    }
  }

  const shouldEnforceRateGuard = !options.fetchImpl || options.enforceRateGuard === true;
  if (shouldEnforceRateGuard) {
    const now = Date.now();
    requestTimestamps = requestTimestamps.filter((ts) => now - ts < WINDOW_MS);
    if (requestTimestamps.length >= MAX_REQUESTS_PER_MINUTE) {
      throw new Error(
        redactSecrets('OpenRouter local rate guard active; cooling down to offline engine.'),
      );
    }
    requestTimestamps.push(now);
  }

  const messages = buildMessages(text, { mode, count, difficulty, hasMath });

  const executeFailover = async () => {
    let lastErrorMessage = 'Unknown OpenRouter failure.';
    let stopRetries = false;

    for (const activeModel of models) {
      if (stopRetries) break;
      for (const activeKey of apiKeys) {
        if (options.signal?.aborted) {
          lastErrorMessage = 'Request aborted by caller.';
          stopRetries = true;
          break;
        }

        const controller =
          !options.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

        try {
          const response = await fetchImpl(OPENROUTER_API_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeKey}`,
              'HTTP-Referer': 'https://studyhelper.local',
              'X-Title': 'StudyHelper',
            },
            body: JSON.stringify({
              model: activeModel,
              temperature: 0.25,
              messages,
            }),
            signal: options.signal ?? controller?.signal,
          });

          if (!response.ok) {
            throw new Error(`OpenRouter request failed with status ${response.status}.`);
          }

          const payload = await response.json();
          const content = payload?.choices?.[0]?.message?.content;
          if (typeof content !== 'string' || !content.trim()) {
            throw new Error('OpenRouter returned an empty completion.');
          }

          const cleanedJson = stripReasoningAndFences(content);
          const parsed = JSON.parse(cleanedJson);
          const questions = normalizeOpenRouterQuestions(parsed, {
            mode,
            count,
            difficulty,
            hasMath,
          });

          if (questions.length === 0) {
            throw new Error('OpenRouter returned no valid schema-compliant questions.');
          }

          const result = {
            mode,
            requestedCount: count,
            difficulty,
            questions,
            totalValidQuestions: questions.length,
            engine: 'openrouter',
            model: activeModel,
            message: '',
          };

          if (!bypassCache) {
            setCachedQuiz(cacheKey, result);
          }

          return cloneQuizResult(result);
        } catch (err) {
          lastErrorMessage = redactSecrets(err?.message || String(err));
          if (options.signal?.aborted) {
            stopRetries = true;
            break;
          }
          if (
            err instanceof TypeError &&
            typeof navigator !== 'undefined' &&
            navigator.onLine === false
          ) {
            stopRetries = true;
            break;
          }
        } finally {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
        }
      }
    }

    throw new Error(
      redactSecrets(
        `OpenRouter failed across all configured keys/models (last error: ${lastErrorMessage})`,
      ),
    );
  };

  const promise = executeFailover();
  if (!bypassCache) {
    inFlightRequests.set(cacheKey, promise);
  }

  try {
    return await promise;
  } finally {
    if (!bypassCache && inFlightRequests.get(cacheKey) === promise) {
      inFlightRequests.delete(cacheKey);
    }
  }
}
