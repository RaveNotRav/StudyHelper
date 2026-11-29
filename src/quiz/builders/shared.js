export {
  BLANK,
  capitalizeFirst,
  choiceShape,
  classifyOptionSemantics,
  formatTerm,
  isPluralTerm,
  sharesSignificantWord,
  significantWords,
  similarLength,
  termWithArticle,
  withinWordLengthBand,
  wordCount,
} from './text.js';
export {
  getTopic,
  groupByTopic,
  normalizeDefinitions,
  normalizeEnumerations,
  normalizeFacts,
  pickTopicGroup,
} from './topics.js';
export {
  containsAnswer,
  falseStatementFor,
  findAttributeSwap,
  getCopula,
  isInterrogativeStatement,
  negateStatement,
  purposeClause,
  statementFor,
} from './statements.js';
export { answerVariants, selectDistractors } from './answers.js';
export { makePairId, makeQuestionId } from './ids.js';
