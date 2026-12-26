import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { spacing, stackAtFontScale } from '@/theme';

import { AppText } from './app-text';
import { TILE_EDGE, useFiguresWidth } from './time-cell';

/** At large text sizes the two columns become two lines, each with its own heading. */
export function useStackedTimes() {
  return useWindowDimensions().fontScale >= stackAtFontScale;
}

/** The names' column. Wide enough for "Maghrib" and "Jumu’ah" on one line. */
const NAME = 76;

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** Column headings, on the edge the digits end at. Hidden from screen readers because every time already says which it is. */
export function TimesHeader({ headings }: { headings: readonly [string, string] }) {
  const figures = useFiguresWidth('field');
  if (useStackedTimes()) return null;
  return (
    <View {...hidden} style={{ flexDirection: 'row', gap: spacing.joint, alignItems: 'flex-end', paddingBottom: spacing.sm }}>
      <View style={{ width: NAME }} />
      {headings.map((heading) => (
        <View key={heading} style={{ flex: 1, alignItems: 'flex-end', paddingEnd: TILE_EDGE }}>
          <View style={{ direction: 'ltr', minWidth: figures, alignItems: 'flex-end' }}>
            <AppText variant="caption" tone="muted">{heading}</AppText>
          </View>
        </View>
      ))}
    </View>
  );
}

/** One row of a day being filled in: a name, and one or two tiles side by side. */
export function TimesRow({ name, headings, first, second, below }: {
  name: string;
  /** Said above each tile once they stand one above the other. Left out where the name says it all. */
  headings?: readonly [string, string];
  first: ReactNode;
  second?: ReactNode;
  /** Messages belonging to this row. */
  below?: ReactNode;
}) {
  const stacked = useStackedTimes();
  return (
    <View style={{ gap: below ? spacing.xs : 0, paddingBottom: below ? spacing.xs : 0 }}>
      {stacked ? (
        <View style={{ gap: spacing.sm, paddingTop: spacing.md }}>
          <AppText variant="heading">{name}</AppText>
          {[first, second].map((content, i) => content != null && (
            <View key={i} style={{ gap: spacing.xs }}>
              {headings && <AppText variant="caption" tone="muted" {...hidden}>{headings[i]}</AppText>}
              {content}
            </View>
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.joint, alignItems: 'stretch' }}>
          <View style={{ width: NAME, justifyContent: 'center', paddingEnd: spacing.xs }}>
            {/* One line always: a prayer's name must not break in the middle. */}
            <AppText variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{name}</AppText>
          </View>
          <View style={{ flex: 1 }}>{first}</View>
          <View style={{ flex: 1 }}>{second}</View>
        </View>
      )}
      {below}
    </View>
  );
}
