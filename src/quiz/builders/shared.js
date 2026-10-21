export {
  BLANK,
  capitalizeFirst,
  choiceShape,
  formatTerm,
  isPluralTerm,
  sharesSignificantWord,
  significantWords,
  similarLength,
  termWithArticle,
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
  negateStatement,
  purposeClause,
  statementFor,
} from './statements.js';
export { answerVariants, selectDistractors } from './answers.js';
export { makePairId, makeQuestionId } from './ids.js';
