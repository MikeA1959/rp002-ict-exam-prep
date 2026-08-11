'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { QUESTIONS, getScenariosForCert } from '../../data/questions';
import { EXAM_PROFILES, getExamProfile } from '../../data/examProfiles';
import { createAbilityState, updateAbility, selectNextQuestion, selectRandomQuestion } from '../../lib/adaptive';
import { budgetSecondsFor } from '../../lib/examBudget';

const STORAGE_PAUSE = 'rp002_examprep_pause_v4';
const STORAGE_USED = 'rp002_examprep_used_v4';
const CERT_LIST = Object.values(EXAM_PROFILES);

function safeGet(key) {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage.getItem(key); } catch (e) { return null; }
}
function safeSet(key, value) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ }
}
function safeRemove(key) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ }
}
function emptyCertUsage() {
  return { low: [], medium: [], high: [], exam: [] };
}
function loadUsedIds() {
  const raw = safeGet(STORAGE_USED);
  let parsed = {};
  if (raw) {
    try { parsed = JSON.parse(raw); } catch (e) { parsed = {}; }
  }
  CERT_LIST.forEach((p) => { if (!parsed[p.id]) parsed[p.id] = emptyCertUsage(); });
  return parsed;
}
function questionType(q) {
  return q.type === 'multiple' ? 'multiple' : 'single';
}
function shuffleCopy(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((v, i) => v === sb[i]);
}

function getPoolForKey(cert, key) {
  const certQuestions = QUESTIONS.filter((q) => q.cert === cert);
  if (key === 'exam') return certQuestions;
  return certQuestions.filter((q) => q.difficulty === key);
}

function getNextRoundPool(cert, key, usedIds) {
  const full = getPoolForKey(cert, key);
  const used = new Set((usedIds[cert] && usedIds[cert][key]) || []);
  let remaining = full.filter((q) => !used.has(q.id));
  let cycled = false;
  if (remaining.length === 0) {
    usedIds[cert][key] = [];
    remaining = full;
    cycled = true;
  }
  return { pool: remaining, cycled, totalAvailable: full.length };
}

// ignoreHistory=true (Start): draw a fresh attempt regardless of past sessions.
// ignoreHistory=false (Continue): exclude previously-seen exam questions, cycling once
// everything in the relevant pool has been seen.
//
// For non-scenario certs (CISSP's adaptive CAT), the candidate pool is the whole cert
// bank and the sitting length is a random draw within questionCount.min/max, same as a
// real CAT exam's variable stopping point.
//
// For scenario-based certs (Claude Architect), the real exam draws a fixed number of
// scenarios per sitting (scenariosPerSitting, e.g. 4 of 6) and the candidate pool is
// restricted to questions belonging to those chosen scenarios - mirroring the real
// exam's "N scenarios drawn per sitting" format rather than drawing from the flat bank.
function computeExamRoundSetup(cert, usedIds, ignoreHistory) {
  const profile = getExamProfile(cert);
  let candidatePool;
  let chosenScenarioIds = null;

  if (profile.scenarioBased) {
    const scenarios = getScenariosForCert(cert) || [];
    const shuffled = shuffleCopy(scenarios.map((s) => s.id));
    chosenScenarioIds = shuffled.slice(0, profile.scenariosPerSitting || shuffled.length);
    candidatePool = QUESTIONS.filter((q) => q.cert === cert && chosenScenarioIds.includes(q.scenarioId));
  } else {
    candidatePool = getPoolForKey(cert, 'exam');
  }

  const used = ignoreHistory ? new Set() : new Set((usedIds[cert] && usedIds[cert].exam) || []);
  let remaining = candidatePool.filter((q) => !used.has(q.id));
  let cycled = false;
  let excludeBaseIds = ignoreHistory ? [] : Array.from(used);
  if (remaining.length === 0) {
    usedIds[cert].exam = [];
    excludeBaseIds = [];
    cycled = true;
    remaining = candidatePool;
  }

  const { min, max } = profile.questionCount;
  let totalForRound;
  let belowFullLength = false;
  if (profile.scenarioBased) {
    // Fixed-form: draw as many as available, capped at the real exam's item count.
    totalForRound = Math.min(remaining.length, max);
    belowFullLength = totalForRound < min;
  } else if (remaining.length < min) {
    totalForRound = remaining.length;
    belowFullLength = true;
  } else {
    const randomTarget = min + Math.floor(Math.random() * (max - min + 1));
    totalForRound = Math.min(randomTarget, remaining.length);
  }

  return {
    totalForRound, cycled, excludeBaseIds, belowFullLength,
    poolSize: remaining.length, candidatePool, chosenScenarioIds,
  };
}

function pickNextExamQuestion(examProfile, candidatePool, excludeIds, abilityState) {
  if (examProfile.examType === 'adaptive') return selectNextQuestion(candidatePool, excludeIds, abilityState);
  return selectRandomQuestion(candidatePool, excludeIds);
}

function formatTime(totalSeconds) {
  const m = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const s = String(totalSeconds % 60).padStart(2, '0');
  return m + ':' + s;
}

export default function ExamApp() {
  const [screen, setScreen] = useState('onboarding');
  const [certification, setCertification] = useState(null);
  const [mode, setMode] = useState(null);
  const [difficulty, setDifficulty] = useState(null);
  const [poolKey, setPoolKey] = useState(null);
  const [pool, setPool] = useState([]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [review, setReview] = useState([]);
  const [elapsed, setElapsed] = useState(0);
  const [round, setRound] = useState(1);
  const [suggestedBudgetSeconds, setSuggestedBudgetSeconds] = useState(null);
  const [ack, setAck] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(null);
  const [checkedIndices, setCheckedIndices] = useState([]);
  const [roundInfo, setRoundInfo] = useState('');
  const [resumeInfo, setResumeInfo] = useState(null);
  const [examScenarioIds, setExamScenarioIds] = useState(null);

  const usedIdsRef = useRef(loadUsedIds());
  const askedIdsRef = useRef([]);
  const examExcludeBaseRef = useRef([]);
  const examRoundTotalRef = useRef(0);
  const examCandidatePoolRef = useRef([]);
  const abilityRef = useRef(createAbilityState());
  const timerRef = useRef(null);

  const examProfile = certification ? getExamProfile(certification) : null;
  const scenarios = certification ? getScenariosForCert(certification) : null;

  const stopTimer = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);
  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
  }, [stopTimer]);

  useEffect(() => {
    refreshResumeInfo();
    return () => stopTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function refreshResumeInfo() {
    const raw = safeGet(STORAGE_PAUSE);
    if (!raw) { setResumeInfo(null); return; }
    try { setResumeInfo(JSON.parse(raw)); } catch (e) { setResumeInfo(null); }
  }

  function markUsed(cert, key, id) {
    if (!usedIdsRef.current[cert]) usedIdsRef.current[cert] = emptyCertUsage();
    if (!usedIdsRef.current[cert][key]) usedIdsRef.current[cert][key] = [];
    if (!usedIdsRef.current[cert][key].includes(id)) usedIdsRef.current[cert][key].push(id);
    safeSet(STORAGE_USED, JSON.stringify(usedIdsRef.current));
  }

  function resetAllToFresh() {
    setCertification(null);
    setMode(null);
    setDifficulty(null);
    setPoolKey(null);
    setPool([]);
    setIndex(0);
    setScore(0);
    setReview([]);
    setElapsed(0);
    setRound(1);
    setSuggestedBudgetSeconds(null);
    setAck(false);
    setAnswered(false);
    setSelectedOptionIndex(null);
    setCheckedIndices([]);
    setRoundInfo('');
    setExamScenarioIds(null);
    askedIdsRef.current = [];
    examExcludeBaseRef.current = [];
    examRoundTotalRef.current = 0;
    examCandidatePoolRef.current = [];
    abilityRef.current = createAbilityState();
  }

  function handleSelectCertification(certId) {
    setCertification(certId);
    setMode(null);
    setDifficulty(null);
    setAck(false);
  }

  function handleSelectMode(newMode) {
    setMode(newMode);
    if (newMode === 'exam') setDifficulty(null);
  }

  const canStart = Boolean(certification) && Boolean(mode) && ack && (mode === 'exam' || Boolean(difficulty));

  function handleStart() {
    const key = mode === 'exam' ? 'exam' : difficulty;
    setPoolKey(key);
    setRound(1);
    setScore(0);
    setReview([]);
    setElapsed(0);
    setAnswered(false);
    setSelectedOptionIndex(null);
    setCheckedIndices([]);
    setRoundInfo('');

    if (mode === 'practice') {
      const p = getPoolForKey(certification, key);
      setPool(p);
      setSuggestedBudgetSeconds(null);
      setExamScenarioIds(null);
    } else {
      const setup = computeExamRoundSetup(certification, usedIdsRef.current, true);
      examRoundTotalRef.current = setup.totalForRound;
      examExcludeBaseRef.current = setup.excludeBaseIds;
      examCandidatePoolRef.current = setup.candidatePool;
      askedIdsRef.current = [];
      abilityRef.current = createAbilityState();
      setExamScenarioIds(setup.chosenScenarioIds);
      const q0 = pickNextExamQuestion(examProfile, setup.candidatePool, setup.excludeBaseIds, abilityRef.current);
      askedIdsRef.current = q0 ? [q0.id] : [];
      setPool(q0 ? [q0] : []);
      setSuggestedBudgetSeconds(budgetSecondsFor(examProfile, setup.totalForRound));
      if (examProfile.scenarioBased) {
        const chosenTitles = (scenarios || [])
          .filter((s) => setup.chosenScenarioIds.includes(s.id))
          .map((s) => s.title)
          .join(', ');
        setRoundInfo(setup.belowFullLength
          ? ("This sitting draws from 4 scenarios (" + chosenTitles + ") - " + setup.totalForRound + " questions available across them right now, versus " + examProfile.questionCount.max + " on the real exam.")
          : ("This sitting draws " + setup.totalForRound + " questions across 4 scenarios: " + chosenTitles + "."));
      } else {
        setRoundInfo(setup.belowFullLength
          ? ("This build has " + setup.poolSize + " questions available for " + examProfile.shortName + " - the full real exam is " + examProfile.questionCount.min + "-" + examProfile.questionCount.max + ", so this sitting uses all " + setup.totalForRound + " available.")
          : ("This sitting uses " + setup.totalForRound + " questions, within the real exam's " + examProfile.questionCount.min + "-" + examProfile.questionCount.max + " range."));
      }
    }
    setIndex(0);
    setScreen('quiz');
    startTimer();
  }

  function handleToggleCheckbox(i) {
    if (answered) return;
    const q = pool[index];
    setCheckedIndices((prev) => {
      if (prev.includes(i)) return prev.filter((x) => x !== i);
      if (prev.length >= q.selectCount) return prev; // don't exceed the required count
      return [...prev, i];
    });
  }

  function recordAnswer(q, isCorrect, chosenLabel, correctLabel) {
    setAnswered(true);
    if (isCorrect) setScore((s) => s + 1);
    setReview((prev) => [...prev, {
      q: q.q, chosen: chosenLabel, correctAns: correctLabel,
      correct: isCorrect, explain: q.explain, src: q.src,
    }]);
    markUsed(certification, poolKey, q.id);
    if (mode === 'exam' && examProfile.examType === 'adaptive') {
      abilityRef.current = updateAbility(abilityRef.current, isCorrect);
    }
  }

  function handleSelectAnswer(optionIndex) {
    if (answered) return;
    const q = pool[index];
    if (!q) return;
    const correct = optionIndex === q.correct;
    setSelectedOptionIndex(optionIndex);
    recordAnswer(q, correct, q.options[optionIndex], q.options[q.correct]);
  }

  function handleSubmitMultiAnswer() {
    if (answered) return;
    const q = pool[index];
    if (!q || checkedIndices.length !== q.selectCount) return;
    const correct = sameSet(checkedIndices, q.correctAnswers);
    const chosenLabel = checkedIndices.slice().sort((a, b) => a - b).map((i) => q.options[i]).join('; ');
    const correctLabel = q.correctAnswers.slice().sort((a, b) => a - b).map((i) => q.options[i]).join('; ');
    recordAnswer(q, correct, chosenLabel, correctLabel);
  }

  function totalForCurrentRound() {
    return mode === 'practice' ? pool.length : examRoundTotalRef.current;
  }

  function handleNext() {
    const total = totalForCurrentRound();
    const nextIndex = index + 1;
    if (nextIndex < total) {
      if (mode === 'exam') {
        const excludeIds = [...examExcludeBaseRef.current, ...askedIdsRef.current];
        const nextQ = pickNextExamQuestion(examProfile, examCandidatePoolRef.current, excludeIds, abilityRef.current);
        if (nextQ) {
          askedIdsRef.current = [...askedIdsRef.current, nextQ.id];
          setPool((prev) => [...prev, nextQ]);
        }
      }
      setIndex(nextIndex);
      setAnswered(false);
      setSelectedOptionIndex(null);
      setCheckedIndices([]);
    } else {
      finishRound();
    }
  }

  function finishRound() {
    stopTimer();
    safeRemove(STORAGE_PAUSE);
    setScreen('results');
  }

  function handlePause() {
    stopTimer();
    const payload = {
      certification, mode, poolKey, poolIds: pool.map((q) => q.id), index, score, review, elapsed, round,
      suggestedBudgetSeconds, askedIds: askedIdsRef.current, examExcludeBaseIds: examExcludeBaseRef.current,
      examRoundTotal: examRoundTotalRef.current, abilityEstimate: abilityRef.current.estimate,
      abilityAnswered: abilityRef.current.answered, examScenarioIds, savedAt: Date.now(),
    };
    safeSet(STORAGE_PAUSE, JSON.stringify(payload));
    setScreen('onboarding');
    refreshResumeInfo();
  }

  function handleExit() {
    if (typeof window !== 'undefined' && !window.confirm('Exit this quiz completely? Your current progress in this session will not be saved (use Pause instead if you want to keep it).')) {
      return;
    }
    stopTimer();
    resetAllToFresh();
    setScreen('onboarding');
    refreshResumeInfo();
  }

  function handleResumeClick() {
    const raw = safeGet(STORAGE_PAUSE);
    if (!raw) return;
    let saved;
    try { saved = JSON.parse(raw); } catch (e) { return; }
    setCertification(saved.certification);
    setMode(saved.mode);
    setPoolKey(saved.poolKey);
    setDifficulty(saved.poolKey === 'exam' ? null : saved.poolKey);
    const certQuestions = QUESTIONS.filter((q) => q.cert === saved.certification);
    setPool(saved.poolIds.map((id) => certQuestions.find((q) => q.id === id)).filter(Boolean));
    setIndex(saved.index);
    setScore(saved.score);
    setReview(saved.review);
    setElapsed(saved.elapsed);
    setRound(saved.round);
    setSuggestedBudgetSeconds(saved.suggestedBudgetSeconds || null);
    setAnswered(false);
    setSelectedOptionIndex(null);
    setCheckedIndices([]);
    setExamScenarioIds(saved.examScenarioIds || null);
    askedIdsRef.current = saved.askedIds || [];
    examExcludeBaseRef.current = saved.examExcludeBaseIds || [];
    examRoundTotalRef.current = saved.examRoundTotal || 0;
    if (saved.mode === 'exam' && saved.examScenarioIds) {
      examCandidatePoolRef.current = certQuestions.filter((q) => saved.examScenarioIds.includes(q.scenarioId));
    } else {
      examCandidatePoolRef.current = certQuestions;
    }
    abilityRef.current = { estimate: saved.abilityEstimate ?? 2, answered: saved.abilityAnswered ?? 0 };
    setRoundInfo(saved.round > 1 ? ('Round ' + saved.round + ' - resumed session.') : '');
    safeRemove(STORAGE_PAUSE);
    setResumeInfo(null);
    setScreen('quiz');
    startTimer();
  }

  function handleDiscardResume() {
    safeRemove(STORAGE_PAUSE);
    setResumeInfo(null);
  }

  function handleRetry() {
    setIndex(0);
    setScore(0);
    setReview([]);
    setElapsed(0);
    setAnswered(false);
    setSelectedOptionIndex(null);
    setCheckedIndices([]);
    setRoundInfo('');
    if (mode === 'exam') abilityRef.current = createAbilityState();
    setScreen('quiz');
    startTimer();
  }

  function handleContinue() {
    let total = 0;
    let info = '';
    if (mode === 'practice') {
      const { pool: newPool, cycled, totalAvailable } = getNextRoundPool(certification, poolKey, usedIdsRef.current);
      setPool(newPool);
      total = newPool.length;
      info = cycled
        ? ('Round ' + (round + 1) + ' - you have now seen all ' + totalAvailable + ' questions available here, so this round starts a fresh cycle.')
        : ('Round ' + (round + 1) + ' - ' + newPool.length + ' question' + (newPool.length === 1 ? '' : 's') + ' you have not seen yet.');
      setSuggestedBudgetSeconds(null);
      setExamScenarioIds(null);
    } else {
      const setup = computeExamRoundSetup(certification, usedIdsRef.current, false);
      examRoundTotalRef.current = setup.totalForRound;
      examExcludeBaseRef.current = setup.excludeBaseIds;
      examCandidatePoolRef.current = setup.candidatePool;
      askedIdsRef.current = [];
      abilityRef.current = createAbilityState();
      setExamScenarioIds(setup.chosenScenarioIds);
      const q0 = pickNextExamQuestion(examProfile, setup.candidatePool, setup.excludeBaseIds, abilityRef.current);
      askedIdsRef.current = q0 ? [q0.id] : [];
      setPool(q0 ? [q0] : []);
      total = setup.totalForRound;
      if (examProfile.scenarioBased) {
        const chosenTitles = (scenarios || [])
          .filter((s) => setup.chosenScenarioIds.includes(s.id))
          .map((s) => s.title)
          .join(', ');
        info = setup.cycled
          ? ('Round ' + (round + 1) + ' - you have now seen everything available across the bank, so this round starts a fresh cycle (' + setup.totalForRound + ' questions, scenarios: ' + chosenTitles + ').')
          : ('Round ' + (round + 1) + ' - ' + setup.totalForRound + ' questions you have not seen yet, across scenarios: ' + chosenTitles + '.');
      } else {
        info = setup.cycled
          ? ('Round ' + (round + 1) + ' - you have now seen all available questions, so this round starts a fresh cycle (' + setup.totalForRound + ' questions this sitting).')
          : ('Round ' + (round + 1) + ' - a fresh sitting of ' + setup.totalForRound + ' questions you have not seen yet.');
      }
      setSuggestedBudgetSeconds(budgetSecondsFor(examProfile, total));
    }
    setRound((r) => r + 1);
    setIndex(0);
    setScore(0);
    setReview([]);
    setElapsed(0);
    setAnswered(false);
    setSelectedOptionIndex(null);
    setCheckedIndices([]);
    setRoundInfo(info);
    setScreen('quiz');
    startTimer();
  }

  function handleRestart() {
    resetAllToFresh();
    setScreen('onboarding');
    refreshResumeInfo();
  }

  const currentQuestion = pool[index];
  const currentType = currentQuestion ? questionType(currentQuestion) : 'single';
  const overBudget = mode === 'exam' && suggestedBudgetSeconds != null && elapsed > suggestedBudgetSeconds;
  const total = totalForCurrentRound();
  const currentScenario = currentQuestion && scenarios ? scenarios.find((s) => s.id === currentQuestion.scenarioId) : null;

  return (
    <>
      <div className="watermark">RP002 ICT EXAM PREP<br />PERSONAL USE ONLY - DO NOT DISTRIBUTE</div>
      <header className="top">
        <div className="brand">RP002 &middot; ICT Exam Prep {examProfile ? <span>| {examProfile.shortName}</span> : null}</div>
        <div className="notice">Downloading and screenshotting this preview is not permitted</div>
      </header>

      <main className="app-main">
        {screen === 'onboarding' && (
          <section className="card">
            {resumeInfo && (
              <div className="resume-banner">
                <strong>You have a paused session</strong>
                <div className="details">
                  {getExamProfile(resumeInfo.certification)?.shortName || resumeInfo.certification}
                  {' '}&middot; {resumeInfo.poolKey === 'exam' ? 'All difficulties (exam simulation)' : (resumeInfo.poolKey.charAt(0).toUpperCase() + resumeInfo.poolKey.slice(1))}
                  {' '}&middot; {resumeInfo.mode === 'exam' ? 'Exam simulation' : 'Practice'} &middot; Round {resumeInfo.round}
                  {' '}&middot; Question {resumeInfo.index + 1} of {resumeInfo.poolIds.length} &middot; Score so far {resumeInfo.score}
                </div>
                <div className="btn-row">
                  <button className="secondary" style={{ marginTop: 0 }} onClick={handleDiscardResume}>Discard</button>
                  <button className="primary" style={{ marginTop: 0 }} onClick={handleResumeClick}>Resume where I left off</button>
                </div>
              </div>
            )}

            <h1>Start your exam prep session</h1>
            <p className="sub">Proof of concept for RP002_ICT_Exam_Prep. No live subscription in this build.</p>

            <label>Certification</label>
            <div className="pill-group">
              {CERT_LIST.map((p) => (
                <div key={p.id} className={'pill' + (certification === p.id ? ' selected' : '')} onClick={() => handleSelectCertification(p.id)}>
                  {p.shortName}
                </div>
              ))}
            </div>

            {examProfile && (
              <div className="mode-desc">
                {examProfile.vendor} &middot; {examProfile.domains.length} domains &middot; real exam: {examProfile.questionCount.min === examProfile.questionCount.max ? examProfile.questionCount.max : (examProfile.questionCount.min + '-' + examProfile.questionCount.max)} questions, {examProfile.timeLimitMinutes} minutes, pass {examProfile.passScore}/{examProfile.passScoreMax}
                {examProfile.scenarioBased ? ('. Scenario-based: ' + examProfile.scenariosPerSitting + ' of ' + examProfile.scenarioCount + ' scenarios drawn per sitting, mixing single-answer and multiple-response items.') : '.'}
              </div>
            )}

            {examProfile && examProfile.scenarioBased && scenarios && (
              <div className="mode-desc">
                <strong>The 6 exam scenarios</strong> (4 are drawn at random each Exam Simulation sitting, same as the real exam):
                <ul>
                  {scenarios.map((s) => (<li key={s.id}><strong>{s.title}</strong> - {s.blurb}</li>))}
                </ul>
              </div>
            )}

            {examProfile && (
              <>
                <label>Would you like to practice, or prefer to imitate a real exam approach?</label>
                <div className="pill-group">
                  <div className={'pill' + (mode === 'practice' ? ' selected' : '')} onClick={() => handleSelectMode('practice')}>Practice</div>
                  <div className={'pill' + (mode === 'exam' ? ' selected' : '')} onClick={() => handleSelectMode('exam')}>Real exam simulation</div>
                </div>
                <div className="mode-desc">
                  Practice lets you pick a difficulty and reveals the correct answer and explanation straight after each question. Exam simulation mixes all difficulty levels together (and, for scenario-based exams, draws from randomly chosen scenarios) and hides feedback until you finish, with a timer against a suggested budget.
                </div>
              </>
            )}

            {mode === 'exam' && examProfile && (
              <div className="exam-info-box">
                {examProfile.examType === 'adaptive' ? (
                  <>
                    <strong>Real exam simulation - what to expect:</strong> The official {examProfile.shortName} exam presents <strong>{examProfile.questionCount.min}-{examProfile.questionCount.max} adaptive questions</strong> within a <strong>{examProfile.timeLimitMinutes / 60}-hour ({examProfile.timeLimitMinutes}-minute)</strong> limit, passing at {examProfile.passScore}/{examProfile.passScoreMax}. This build&rsquo;s bank currently holds <strong>{getPoolForKey(certification, 'exam').length} practice questions</strong> for this certification, mixed across all difficulty levels.{' '}
                    {getPoolForKey(certification, 'exam').length >= examProfile.questionCount.min
                      ? ('Each sitting draws a realistic ' + examProfile.questionCount.min + '-' + examProfile.questionCount.max + ' questions, same as the real exam, rather than the whole bank at once.')
                      : ("Since the bank is still below the real exam's " + examProfile.questionCount.min + '-question minimum, each sitting currently uses everything available until the bank grows further.')}
                    {' '}Question order adapts to your answers (harder after correct answers, easier after incorrect ones) using a simplified approximation, not {examProfile.orgDisplayName}&rsquo;s proprietary scoring model.
                  </>
                ) : (
                  <>
                    <strong>Real exam simulation - what to expect:</strong> The official {examProfile.name} ({examProfile.examCode}) exam is a fixed <strong>{examProfile.questionCount.max}-item</strong> exam within a <strong>{examProfile.timeLimitMinutes}-minute</strong> limit, passing at a scaled score of {examProfile.passScore}/{examProfile.passScoreMax}. Unlike CISSP, this exam is <strong>not adaptive</strong>. It is <strong>scenario-based</strong>: {examProfile.scenariosPerSitting} of {examProfile.scenarioCount} fixed scenarios are drawn at random each sitting, and items mix single-answer multiple choice with multiple-response (&ldquo;select N&rdquo;) questions - this build now replicates both of those mechanics.{' '}
                    {(() => {
                      const perScenario = 10; // current bank depth per scenario, see data file header
                      const perSittingMax = perScenario * (examProfile.scenariosPerSitting || 4);
                      return perSittingMax >= examProfile.questionCount.max
                        ? ('This build’s bank now supports a full ' + examProfile.questionCount.max + '-question sitting.')
                        : ('This build’s bank currently supports up to ' + perSittingMax + ' questions per sitting (' + perScenario + ' per scenario × ' + (examProfile.scenariosPerSitting || 4) + ' scenarios drawn) - the real exam is ' + examProfile.questionCount.max + '. Growing each scenario toward ~15 questions is the next content task.');
                    })()}
                  </>
                )}
                {' '}Starting a new attempt always draws a fresh full sitting; use &ldquo;Continue&rdquo; after finishing to specifically get questions you have not seen yet. A suggested time budget will show on the timer once you start.
              </div>
            )}

            {mode === 'practice' && examProfile && (
              <div id="difficulty-section">
                <label>Difficulty</label>
                <div className="pill-group">
                  {['low', 'medium', 'high'].map((level) => (
                    <div key={level} className={'pill' + (difficulty === level ? ' selected' : '')} onClick={() => setDifficulty(level)}>
                      {level.charAt(0).toUpperCase() + level.slice(1)}
                    </div>
                  ))}
                </div>
                <div className="mode-desc">Difficulty tags are this app&rsquo;s own categorisation for practice filtering, not an official rating from {examProfile.orgDisplayName}. Some questions in Practice mode are multiple-response (&ldquo;select N&rdquo;) items, marked clearly on the question itself.</div>
              </div>
            )}

            {examProfile && (
              <div className="disclaimer-box">
                <strong>Before you start:</strong>
                <ul>
                  <li>This is a text-based proof of concept - hands-on labs are not provided.</li>
                  <li>Completing this quiz is not a guarantee of passing the official {examProfile.shortName} exam.</li>
                  <li>Questions are original practice items written for this POC, not official {examProfile.orgDisplayName} exam content, and are not affiliated with or endorsed by {examProfile.orgDisplayName}.</li>
                </ul>
              </div>
            )}

            {examProfile && (
              <div className="check-row">
                <input type="checkbox" id="ack" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                <label htmlFor="ack" style={{ margin: 0, fontWeight: 400, color: 'var(--text-dim)' }}>
                  I understand this is a proof of concept, not official exam material, and does not guarantee a pass.
                </label>
              </div>
            )}

            {examProfile && (
              <div className="refs">
                <strong>Recommended reference reading (official source):</strong>{' '}
                {examProfile.sourceReference}
              </div>
            )}

            <button className="primary" disabled={!canStart} onClick={handleStart}>
              {examProfile ? ('Start ' + examProfile.shortName + ' ' + (mode === 'exam' ? 'exam simulation' : 'practice quiz')) : 'Select a certification to begin'}
            </button>
          </section>
        )}

        {screen === 'quiz' && currentQuestion && examProfile && (
          <section className="card">
            <div className="quiz-header-row">
              <div>
                <div>Question {index + 1} of {total}</div>
                {roundInfo && <div className="round-info">{roundInfo}</div>}
              </div>
              <div className="right">
                <div className={'timer' + (overBudget ? ' over-budget' : '')}>Time: {formatTime(elapsed)}</div>
                {mode === 'exam' && suggestedBudgetSeconds != null && (
                  <div className="timer-budget">Suggested target: {formatTime(suggestedBudgetSeconds)}</div>
                )}
                <div className="header-btn-row">
                  <button className="pause-btn" onClick={handlePause}>&#9208; Pause &amp; save</button>
                  <button className="pause-btn exit-btn" onClick={handleExit}>&#10005; Exit</button>
                </div>
              </div>
            </div>
            <div className="progress-row">
              <span>Score: {score}</span>
              <span className="tag modebadge">{examProfile.shortName} &middot; {mode === 'exam' ? 'Exam simulation' : 'Practice'}</span>
            </div>
            <div className="progress-bar"><div className="progress-fill" style={{ width: ((index / total) * 100) + '%' }} /></div>

            {mode === 'practice' && (
              <span className={'tag ' + currentQuestion.difficulty}>
                {currentQuestion.difficulty.charAt(0).toUpperCase() + currentQuestion.difficulty.slice(1)}
              </span>
            )}
            {currentScenario && (
              <div className="round-info" style={{ marginBottom: 8 }}>Scenario: {currentScenario.title}</div>
            )}
            <div className="domain-label">{currentQuestion.domain}</div>
            <div className="q-text">
              {currentQuestion.q}
              {currentType === 'multiple' && (
                <span className="tag modebadge" style={{ marginLeft: 8 }}>Select {currentQuestion.selectCount}</span>
              )}
            </div>

            {currentType === 'single' && (
              <div>
                {currentQuestion.options.map((opt, i) => {
                  let cls = 'option';
                  if (answered && mode === 'practice') {
                    if (i === currentQuestion.correct) cls += ' correct';
                    else if (i === selectedOptionIndex) cls += ' incorrect';
                  } else if (answered && mode === 'exam' && i === selectedOptionIndex) {
                    cls += ' selected';
                  }
                  return (
                    <button key={i} className={cls} disabled={answered} onClick={() => handleSelectAnswer(i)}>
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}

            {currentType === 'multiple' && (
              <div>
                {currentQuestion.options.map((opt, i) => {
                  let cls = 'option option-checkbox';
                  const isChecked = checkedIndices.includes(i);
                  if (answered && mode === 'practice') {
                    if (currentQuestion.correctAnswers.includes(i)) cls += ' correct';
                    else if (isChecked) cls += ' incorrect';
                  } else if (isChecked) {
                    cls += ' selected';
                  }
                  if (answered) cls += ' option-disabled';
                  return (
                    <label key={i} className={cls}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={answered}
                        onChange={() => handleToggleCheckbox(i)}
                        style={{ marginRight: 10 }}
                      />
                      {opt}
                    </label>
                  );
                })}
                {!answered && (
                  <button
                    className="primary"
                    disabled={checkedIndices.length !== currentQuestion.selectCount}
                    onClick={handleSubmitMultiAnswer}
                  >
                    Submit answer ({checkedIndices.length}/{currentQuestion.selectCount} selected)
                  </button>
                )}
              </div>
            )}

            {answered && mode === 'practice' && (
              <div className="explain">
                <strong>{review[review.length - 1] && review[review.length - 1].correct ? 'Correct.' : 'Not quite.'}</strong> {currentQuestion.explain}
                <span className="src">Source reference: {currentQuestion.src}</span>
              </div>
            )}
            {answered && mode === 'exam' && (
              <div className="exam-note">Answer recorded. In exam simulation mode, feedback and explanations are revealed once you finish the full set.</div>
            )}

            {answered && (
              <button className="primary" onClick={handleNext}>Next question</button>
            )}
          </section>
        )}

        {screen === 'results' && examProfile && (
          <section className="card">
            <div className="score-hero">
              <div className="big">{score}/{pool.length}</div>
              <div className="lbl">correct - {Math.round((score / pool.length) * 100)}%</div>
              <div className="time">Completed in {formatTime(elapsed)}</div>
            </div>
            <h2 style={{ marginTop: 24 }}>Review</h2>
            <div>
              {review.map((r, i) => (
                <div key={i} className="review-item">
                  <div className="q">{i + 1}. {r.q}</div>
                  <div className={'ans ' + (r.correct ? 'right' : 'wrong')}>Your answer: {r.chosen} {r.correct ? '✓' : '✗'}</div>
                  {!r.correct && <div className="ans right">Correct answer: {r.correctAns}</div>}
                  <div style={{ color: 'var(--text-dim)', marginTop: 4 }}>{r.explain}</div>
                  <div className="src" style={{ color: 'var(--accent-2)', fontSize: 11.5, marginTop: 4 }}>Source reference: {r.src}</div>
                </div>
              ))}
            </div>
            <button className="secondary" onClick={handleRetry}>Retry this exact set again</button>
            <button className="tertiary" onClick={handleContinue}>Continue - more questions</button>
            <button className="primary" onClick={handleRestart}>Choose a new certification, difficulty or mode</button>
            <button className="secondary exit-btn" onClick={handleRestart}>&#10005; Exit</button>
          </section>
        )}
      </main>

      <footer className="foot">
        RP002_ICT_Exam_Prep - Claude-built proof of concept &middot; Practice content only, not affiliated with or endorsed by (ISC)&sup2; or Anthropic.
      </footer>
    </>
  );
}
