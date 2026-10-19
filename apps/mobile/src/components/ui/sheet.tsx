import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  type BottomSheetModalProps,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
import type { Ref } from 'react';

import { useColors, useReduceMotion } from '@/theme/hooks';
import { radius } from '@/theme/tokens';

const backdrop = (props: BottomSheetBackdropProps) => (
  <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />
);

type SheetProps = Omit<BottomSheetModalProps, 'children'> & {
  children: React.ReactNode;
  ref?: Ref<BottomSheetModal>;
};

/**
 * Themed bottom sheet sized to its content. Open with `ref.current?.present()`.
 * Needs BottomSheetModalProvider (root layout).
 */
export function Sheet({ children, ref, ...props }: SheetProps) {
  const c = useColors();
  const reduceMotion = useReduceMotion();
  return (
    <BottomSheetModal
      ref={ref}
      backdropComponent={backdrop}
      animateOnMount={!reduceMotion}
      backgroundStyle={{ backgroundColor: c.surface, borderRadius: radius.sheet }}
      handleIndicatorStyle={{ backgroundColor: c.line }}
      accessible={false}
      {...props}
    >
      <BottomSheetView className="px-gutter pb-section">{children}</BottomSheetView>
    </BottomSheetModal>
  );
}
