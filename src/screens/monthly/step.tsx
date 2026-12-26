import type { ReactNode, Ref } from 'react';
import { FlatList, View, type FlatListInstance, type FlatListProps, type ViewInstance } from 'react-native';

import { useBottomInset, useSideInsets } from '@/components/screen';
import { maxWidth, spacing, useColors } from '@/theme';

/** A screen whose list draws only what is in view. Otherwise like Screen, with its footer, or a dock in place of it. */
export function ListStep<T>({ footer, dock, listRef, frameRef, ...list }: Omit<FlatListProps<T>, 'ref'> & {
  footer: ReactNode;
  dock?: ReactNode;
  listRef?: Ref<FlatListInstance>;
  /** The part of the screen the list has. */
  frameRef?: Ref<ViewInstance>;
}) {
  const colors = useColors();
  const side = useSideInsets();
  const bottom = useBottomInset();
  const column = { width: '100%', maxWidth, alignSelf: 'center' } as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View ref={frameRef} collapsable={false} style={{ flex: 1 }}>
        <FlatList
          ref={listRef} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ ...column, ...side, paddingBottom: spacing.xxl }}
          {...list}
        />
      </View>
      {dock ?? (
        <View style={{ ...side, paddingTop: spacing.md, paddingBottom: spacing.md + bottom }}>
          <View style={[column, { gap: spacing.sm }]}>{footer}</View>
        </View>
      )}
    </View>
  );
}
