// Suggested (non-enforced) time budget for Exam Simulation mode, scaled from the real
// certification's own question count / time limit (from the exam profile) down to however
// many questions are actually in our bank right now. This mirrors the disclosure shown in
// the original POC for CISSP, generalised to work for any certification profile.

export function budgetSecondsFor(examProfile, numQuestions) {
  const avgQ = (examProfile.questionCount.min + examProfile.questionCount.max) / 2;
  const paceMinPerQ = examProfile.timeLimitMinutes / avgQ;
  return Math.round(numQuestions * paceMinPerQ * 60);
}
