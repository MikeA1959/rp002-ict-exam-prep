// Exam-profile data model, per RP002 POC-to-Production Plan (section: "An exam-profile
// data model, per certification"). Each certification the platform supports has one
// entry here, sourced from the certifying body's own exam outline and re-verified
// periodically (exam formats do change - CISSP itself was refreshed April 2024).
//
// TODO (Phase 2): add profiles for CompTIA Security+, CISM, CEH, CISA, CCSP in that
// order, per the confirmed Phase 2 certification priority.

export const EXAM_PROFILES = {
  CISSP: {
    id: 'CISSP',
    name: 'CISSP - Certified Information Systems Security Professional',
    shortName: 'CISSP',
    vendor: 'ISC2',
    orgDisplayName: '(ISC)\u00b2',
    domains: [
      'Security & Risk Management',
      'Asset Security',
      'Security Architecture & Engineering',
      'Communication & Network Security',
      'Identity & Access Management (IAM)',
      'Security Assessment & Testing',
      'Security Operations',
      'Software Development Security',
    ],
    questionCount: { min: 100, max: 150 },
    timeLimitMinutes: 180,
    passScore: 700,
    passScoreMax: 1000,
    examType: 'adaptive', // Computerized Adaptive Testing (CAT)
    sourceReference: 'ISC2 CISSP Certification Exam Outline',
    lastVerified: '2026-08-10',
  },
  CLAUDE_ARCHITECT: {
    id: 'CLAUDE_ARCHITECT',
    name: 'Claude Certified Architect - Foundations',
    shortName: 'Claude Architect',
    vendor: 'Anthropic',
    orgDisplayName: 'Anthropic',
    examCode: 'CCAR-F',
    domains: [
      'Agentic Architecture & Orchestration',
      'Tool Design & MCP Integration',
      'Claude Code Configuration & Workflows',
      'Prompt Engineering & Structured Output',
      'Context Management & Reliability',
    ],
    domainWeights: {
      'Agentic Architecture & Orchestration': 0.27,
      'Tool Design & MCP Integration': 0.18,
      'Claude Code Configuration & Workflows': 0.20,
      'Prompt Engineering & Structured Output': 0.20,
      'Context Management & Reliability': 0.15,
    },
    questionCount: { min: 60, max: 60 }, // fixed-form, not adaptive
    timeLimitMinutes: 120,
    passScore: 720,
    passScoreMax: 1000,
    examType: 'linear', // fixed-form, scenario-based (4 of 6 scenarios per real sitting)
    scenarioBased: true, // real exam draws 4 of 6 fixed scenarios, each framing a cluster of items
    scenarioCount: 6, // total scenarios in the bank (see data/certifications/claude_architect.js)
    scenariosPerSitting: 4, // scenarios drawn per real exam sitting
    itemTypes: ['single', 'multiple'], // real exam mixes single-answer and multiple-response items
    sourceReference: 'Claude Certified Architect - Foundations Exam Guide (Anthropic, v1.0, effective July 2026)',
    lastVerified: '2026-08-10',
  },
};

export function getExamProfile(certId) {
  return EXAM_PROFILES[certId] || null;
}
