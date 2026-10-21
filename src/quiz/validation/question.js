import { isRecord } from './common.js';

/**
 * @param {object} question
 * @returns {string | null}
 */
export function correctAnswerText(question) {
  if (!isRecord(question)) {
    return null;
  }

  if (question.type === 'multiple_choice') {
    if (typeof question.answer === 'string' && question.answer.trim()) {
      return question.answer;
    }
    if (typeof question.correctAnswer === 'string' && question.correctAnswer.trim()) {
      return question.correctAnswer;
    }
    if (Array.isArray(question.choices)) {
      if (Number.isInteger(question.correctIndex)) {
        const choice = question.choices[question.correctIndex];
        if (typeof choice === 'string') return choice;
        if (isRecord(choice) && typeof choice.text === 'string') return choice.text;
      }
      if (typeof question.correctChoiceId === 'string') {
        const choice = question.choices.find(
          (item) => isRecord(item) && item.id === question.correctChoiceId,
        );
        if (isRecord(choice) && typeof choice.text === 'string') return choice.text;
      }
    }
  }

  if (
    (question.type === 'fill_in_blank' || question.type === 'identification') &&
    typeof question.answer === 'string'
  ) {
    return question.answer;
  }

  return null;
}

/**
 * @param {object} question
 * @returns {string[]}
 */
export function answerTexts(question) {
  if (!isRecord(question)) {
    return [];
  }

  if (question.type === 'enumeration') {
    const values = [];
    if (Array.isArray(question.answers)) {
      values.push(...question.answers.filter((value) => typeof value === 'string'));
    }
    if (Array.isArray(question.acceptedAnswers)) {
      for (const group of question.acceptedAnswers) {
        if (Array.isArray(group)) {
          values.push(...group.filter((value) => typeof value === 'string'));
        }
      }
    }
    return values;
  }

  if (question.type === 'matchmaking' && Array.isArray(question.items)) {
    return question.items
      .map((item) => (isRecord(item) && typeof item.answer === 'string' ? item.answer : ''))
      .filter(Boolean);
  }

  const values = [];
  const answer = correctAnswerText(question);
  if (answer) {
    values.push(answer);
  }
  if (Array.isArray(question.acceptedAnswers)) {
    values.push(
      ...question.acceptedAnswers.filter((value) => typeof value === 'string'),
    );
  }
  return values;
}

/**
 * @param {object} question
 * @returns {string}
 */
export function answerKey(question) {
  if (!isRecord(question)) {
    return '';
  }

  if (question.type === 'true_false') {
    const term = isRecord(question.source) && typeof question.source.term === 'string'
      ? question.source.term
      : question.statement ?? question.prompt;
    return `${term ?? ''}|${String(question.answer)}`;
  }

  if (question.type === 'matchmaking' && Array.isArray(question.items)) {
    return question.items
      .map((item) => {
        if (!isRecord(item)) return '';
        return `${item.description ?? ''}|${item.answer ?? ''}`;
      })
      .sort()
      .join('||');
  }

  if (question.type === 'enumeration') {
    return Array.isArray(question.answers)
      ? [...question.answers].map(String).sort().join('|')
      : '';
  }

  return correctAnswerText(question) ?? '';
}

/**
 * @param {object} question
 * @returns {string}
 */
export function questionText(question) {
  if (!isRecord(question)) {
    return '';
  }

  if (question.type === 'true_false') {
    return question.statement ?? question.prompt ?? '';
  }

  if (question.type === 'matchmaking' && Array.isArray(question.items)) {
    return question.items
      .map((item) => (isRecord(item) ? `${item.description ?? ''} ${item.answer ?? ''}` : ''))
      .join(' ');
  }

  if (question.type === 'enumeration') {
    return `${question.prompt ?? ''} ${Array.isArray(question.answers) ? question.answers.join(' ') : ''}`;
  }

  return `${question.prompt ?? ''} ${correctAnswerText(question) ?? ''}`;
}
