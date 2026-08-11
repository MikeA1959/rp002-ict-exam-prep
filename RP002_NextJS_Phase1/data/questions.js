// Aggregates all certifications' question banks into a single QUESTIONS export.
// Each question carries a `cert` field so the app can scope practice/exam sittings to
// whichever certification the student selects on the onboarding screen.

import { CISSP_QUESTIONS } from './certifications/cissp';
import { CLAUDE_ARCHITECT_QUESTIONS, CLAUDE_ARCHITECT_SCENARIOS } from './certifications/claude_architect';

export const QUESTIONS = [...CISSP_QUESTIONS, ...CLAUDE_ARCHITECT_QUESTIONS];

// Scenario-based certifications (currently only Claude Architect) expose a fixed set of
// scenarios that frame groups of exam-simulation questions, mirroring the real exam's
// "N of M scenarios drawn per sitting" format. Certifications without scenarios (e.g.
// CISSP's adaptive CAT model) simply have no entry here.
export const SCENARIOS_BY_CERT = {
  CLAUDE_ARCHITECT: CLAUDE_ARCHITECT_SCENARIOS,
};

export function getScenariosForCert(certId) {
  return SCENARIOS_BY_CERT[certId] || null;
}
