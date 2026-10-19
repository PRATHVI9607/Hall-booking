import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { isStep } from '@/features/manage/checklist';
import { StepSwitch } from '@/features/manage/step-switch';

/** Edit one section of an existing hall with the same form as the wizard step. */
export default function EditHallSection() {
  const { id, section } = useLocalSearchParams<{ id: string; section: string }>();
  if (!isStep(section))
    return <Redirect href={{ pathname: '/manage/hall/[id]', params: { id } }} />;
  return (
    <StepSwitch
      step={section}
      hallId={id}
      mode="edit"
      onDone={() => (router.canGoBack() ? router.back() : router.replace('/halls'))}
      onFix={(target) =>
        router.replace({
          pathname: '/manage/hall/[id]/edit/[section]',
          params: { id, section: target },
        })
      }
    />
  );
}
