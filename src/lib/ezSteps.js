// EZ mode: step-by-step prescription wizard.
// Same shared editor state as Editor/Split/Preview — EZ only changes
// which section is visible, so switching modes loses nothing.
export const EZ_STEPS = [
  { id: 'patient', label: 'Patient Information' },
  { id: 'clinical', label: 'Complaints & Examination' },
  { id: 'medicines', label: 'Medicines (Rx)' },
  { id: 'advice', label: 'Advice' },
  { id: 'preview', label: 'Preview & Print' },
];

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
