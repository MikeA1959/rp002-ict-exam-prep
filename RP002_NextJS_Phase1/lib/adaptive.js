// Lightweight, disclosed-as-approximate adaptive item selection for Exam Simulation mode.
//
// Real CISSP CAT uses Item Response Theory (IRT) with proprietary difficulty/discrimination
// parameters per question that ISC2 does not publish. We only have three difficulty tiers
// (low/medium/high) per question, so this engine approximates adaptive behaviour rather than
// replicating ISC2's actual scoring model. This MUST stay disclosed to students in the UI,
// same as the POC already discloses its practice content is unofficial.
//
// Approach: maintain a running "ability estimate" on a continuous 1 (low) - 3 (high) scale.
// After each answer, nudge the estimate up (correct) or down (incorrect), with the step size
// shrinking as more questions are answered (so early answers move the estimate more than later
// ones - a crude analogue of CAT's decreasing item information over time). Pick the next
// question from the tier closest to the current estimate, preferring ones not yet seen.

const TIER_VALUE = { low: 1, medium: 2, high: 3 };
const VALUE_TIER = { 1: 'low', 2: 'medium', 3: 'high' };

export function createAbilityState() {
  return { estimate: 2, answered: 0 }; // start at 'medium'
}

export function updateAbility(state, wasCorrect) {
  const stepSize = Math.max(0.15, 0.6 - state.answered * 0.03); // shrinks over time
  const delta = wasCorrect ? stepSize : -stepSize;
  const estimate = Math.min(3, Math.max(1, state.estimate + delta));
  return { estimate, answered: state.answered + 1 };
}

function nearestTier(estimate) {
  const rounded = Math.round(estimate);
  return VALUE_TIER[Math.min(3, Math.max(1, rounded))];
}

// Selects the next question: prefers the tier nearest the current ability estimate,
// falling back to adjacent tiers, then to whatever is left, always excluding questions
// already asked in this session.
export function selectNextQuestion(allQuestions, askedIds, abilityState) {
  const targetTier = nearestTier(abilityState.estimate);
  const tierOrder = [targetTier, ...['low', 'medium', 'high'].filter(t => t !== targetTier)];
  const asked = new Set(askedIds);

  for (const tier of tierOrder) {
    const candidates = allQuestions.filter(q => q.difficulty === tier && !asked.has(q.id));
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
  }
  return null; // question bank exhausted
}

// For fixed-form (non-adaptive) exams such as Claude Certified Architect - Foundations,
// which does not use CAT: just pick a random not-yet-asked question, ignoring the ability
// estimate entirely. Mirrors the shape of selectNextQuestion so call sites can branch on
// examType without otherwise changing their logic.
export function selectRandomQuestion(allQuestions, askedIds) {
  const asked = new Set(askedIds);
  const candidates = allQuestions.filter(q => !asked.has(q.id));
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
