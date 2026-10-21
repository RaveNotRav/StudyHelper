import { normalizeWhitespace } from '../extraction/text.js';

/**
 * @param {unknown} value
 * @returns {string}
 */
export function getTopic(value) {
  return normalizeWhitespace(value?.topic) || 'General';
}

/**
 * @param {unknown} input
 * @returns {Array<{ kind?: string, term: string, definition: string, statement?: string, topic: string }>}
 */
export function normalizeDefinitions(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const seen = new Set();
  const definitions = [];

  for (const item of input) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    if (item.kind && item.kind !== 'definition') {
      continue;
    }

    const term = normalizeWhitespace(item.term);
    const definition = normalizeWhitespace(item.definition);
    if (!term || !definition) {
      continue;
    }

    const key = `${term.toLowerCase()}::${definition.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    definitions.push({ ...item, term, definition, topic: getTopic(item) });
  }

  return definitions;
}

/**
 * @param {unknown} input
 * @returns {Array<{ kind?: string, term?: string | null, definition?: string | null, statement: string, topic: string }>}
 */
export function normalizeFacts(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const facts = [];
  const seen = new Set();

  for (const item of input) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const statement = normalizeWhitespace(item.statement);
    if (!statement || seen.has(statement.toLowerCase())) {
      continue;
    }

    seen.add(statement.toLowerCase());
    facts.push({
      ...item,
      term: item.term ? normalizeWhitespace(item.term) : null,
      definition: item.definition ? normalizeWhitespace(item.definition) : null,
      statement,
      topic: getTopic(item),
    });
  }

  return facts;
}

/**
 * @param {unknown} input
 * @returns {Array<{ term: string, items: string[], enumerationKind: string, statement: string, topic: string }>}
 */
export function normalizeEnumerations(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const enumerations = [];
  const seen = new Set();

  for (const item of input) {
    if (!item || typeof item !== 'object' || item.kind !== 'enumeration') {
      continue;
    }

    const term = normalizeWhitespace(item.term);
    const items = Array.isArray(item.items)
      ? item.items.map((value) => normalizeWhitespace(value)).filter(Boolean)
      : [];
    if (!term || items.length < 2) {
      continue;
    }

    const key = `${term.toLowerCase()}::${items.map((value) => value.toLowerCase()).join('|')}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    enumerations.push({
      term,
      items,
      enumerationKind: normalizeWhitespace(item.enumerationKind) || 'types',
      statement: normalizeWhitespace(item.statement),
      topic: getTopic(item),
    });
  }

  return enumerations;
}

/**
 * @param {unknown} input
 * @returns {Array<{ topic: string, items: Array<object> }>}
 */
export function groupByTopic(input) {
  const groups = [];
  const indexByTopic = new Map();

  for (const item of Array.isArray(input) ? input : []) {
    const topic = getTopic(item);
    const key = topic.toLowerCase();
    let group = indexByTopic.get(key);

    if (!group) {
      group = { topic, items: [] };
      indexByTopic.set(key, group);
      groups.push(group);
    }

    group.items.push(item);
  }

  return groups;
}

/**
 * @param {unknown} input
 * @param {{ pick: <T>(items: T[]) => T | undefined }} random
 * @param {{ topic?: string, topicCounts?: Record<string, number>, minItems?: number }} [options]
 * @returns {{ topic: string, items: Array<object> } | null}
 */
export function pickTopicGroup(input, random, options = {}) {
  const minItems = options.minItems ?? 1;
  let groups = groupByTopic(input).filter((group) => group.items.length >= minItems);

  if (options.topic) {
    const requested = normalizeWhitespace(options.topic).toLowerCase();
    return groups.find((group) => group.topic.toLowerCase() === requested) ?? null;
  }

  if (groups.length === 0) {
    return null;
  }

  if (options.topicCounts) {
    const counts = options.topicCounts;
    const minimum = Math.min(
      ...groups.map((group) => Number(counts[group.topic] ?? counts[group.topic.toLowerCase()] ?? 0)),
    );
    groups = groups.filter(
      (group) => Number(counts[group.topic] ?? counts[group.topic.toLowerCase()] ?? 0) === minimum,
    );
  }

  return random.pick(groups) ?? null;
}
