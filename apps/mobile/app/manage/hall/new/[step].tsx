import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { isStep, STEPS, type StepKey } from '@/features/manage/checklist';
import { StepSwitch } from '@/features/manage/step-switch';

/** "List your hall" wizard: 6 steps, autosaved as a draft (PRD §4.3). `id` once created. */
export default function NewHallStep() {
  const { step, id } = useLocalSearchParams<{ step: string; id?: string }>();
  if (!isStep(step) || (step !== 'basics' && !id)) {
    return <Redirect href="/manage/hall/new/basics" />;
  }
  const go = (next: StepKey, hallId: string) =>
    router.push({ pathname: '/manage/hall/new/[step]', params: { step: next, id: hallId } });

  return (
    <StepSwitch
      step={step}
      hallId={id}
      mode="wizard"
      onDone={(hallId) => {
        const next = STEPS[STEPS.indexOf(step) + 1];
        if (next) return go(next, hallId);
        // Submitted: leave the wizard for the hall's overview.
        router.dismissAll();
        router.push({ pathname: '/manage/hall/[id]', params: { id: hallId } });
      }}
      onFix={(target) => go(target, id!)}
    />
  );
}
