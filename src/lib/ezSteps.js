// EZ mode: step-by-step prescription wizard.
// Same shared editor state as Editor/Split/Preview — EZ only changes
// which section is visible, so switching modes loses nothing.
// One section per step, in editor order.
export const EZ_STEPS = [
  { id: 'patient', label: 'Patient Information', shortLabel: 'Patient' },
  { id: 'complaints', label: 'Chief Complaints', shortLabel: 'Complaints' },
  { id: 'pastHistory', label: 'Past History', shortLabel: 'Past History' },
  { id: 'examination', label: 'On Examination (O/E)', shortLabel: 'O/E' },
  { id: 'diagnosis', label: 'Diagnosis', shortLabel: 'Diagnosis' },
  { id: 'investigations', label: 'Investigations', shortLabel: 'Tests' },
  { id: 'medicines', label: 'Medicines (Rx)', shortLabel: 'Medicines' },
  { id: 'advice', label: 'Advice', shortLabel: 'Advice' },
  { id: 'preview', label: 'Preview & Print', shortLabel: 'Preview' },
];

// Steps served by ClinicalSection (one card each).
export const EZ_CLINICAL_STEP_IDS = ['complaints', 'pastHistory', 'examination', 'diagnosis', 'investigations'];

export const clampEzStep = (step) =>
  Math.min(Math.max(Number(step) || 0, 0), EZ_STEPS.length - 1);

export const nextEzStep = (step) => clampEzStep(clampEzStep(step) + 1);
export const prevEzStep = (step) => clampEzStep(clampEzStep(step) - 1);
export const isLastEzStep = (step) => clampEzStep(step) === EZ_STEPS.length - 1;

// Warn (never hard-block) when leaving Patient Information without a name.
export const ezStepWarning = (step, patient) => {
  if (EZ_STEPS[clampEzStep(step)]?.id === 'patient' && !String(patient?.name || '').trim()) {
    return 'Patient name is missing — you can continue, but a name is required before Save/Print.';
  }
  return '';
};
