import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use, type ReactNode, type Ref } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardOpen } from '@/hooks/use-keyboard-open';
import { maxWidth, spacing, useColors } from '@/theme';

import { AppText } from './app-text';

interface ScreenProps {
  children: ReactNode;
  /** The page's name, in large type at the top. */
  title?: string;
  /** One round button above the title, on a screen without a navigation header. */
  action?: ReactNode;
  /** Stays above the keyboard and the home indicator. */
  footer?: ReactNode;
  /** Replaces the footer and runs edge to edge: the number pad. */
  dock?: ReactNode;
  /** Screens without a navigation header clear the status bar themselves. */
  headerless?: boolean;
  /** One of the tabs. */
  tab?: boolean;
  scrollRef?: Ref<ScrollViewInstance>;
  /** The height left for scrolling, told again whenever a dock or keyboard changes it. */
  onViewport?: (height: number) => void;
}

/** How tall the tab bar is on Android, where a screen inside a tab ends above it. */
export const ANDROID_TAB_BAR = 80;

/** Space to leave at the sides: the margin, or more where a notch cuts into a phone on its side. */
export function useSideInsets(margin: number = spacing.edge) {
  const { left, right } = useSafeAreaInsets();
  // Notches are physical, so these are too. A phone on its side has the same inset at both ends.
  const side = Math.max(left, right);
  return { paddingHorizontal: Math.max(margin, side + (side > 0 ? spacing.sm : 0)) };
}

/** What to keep clear at the bottom. On Android the tab bar already keeps its own space; on iOS it counts as an inset. */
export function useBottomInset(tab = false): number {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();
  return keyboard || (tab && Platform.OS === 'android') ? 0 : bottom;
}

export function Screen({ children, title, action, footer, dock, headerless = false, tab = false, scrollRef, onViewport }: ScreenProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const headerHeight = use(HeaderHeightContext) ?? 0;
  const side = useSideInsets();
  const bottom = useBottomInset(tab);
  const own = headerless || tab;
  const column = { width: '100%', maxWidth, alignSelf: 'center' } as const;
  const below = footer != null || dock != null;
  const titled = title != null && showsPageTitle(own);
  return (
    <KeyboardAvoidingView
      enabled={Platform.OS === 'android' || below}
      behavior="padding"
      // The view starts under the header, and the keyboard is measured from the top of the screen.
      keyboardVerticalOffset={own ? 0 : headerHeight}
      style={{ flex: 1, backgroundColor: colors.background, paddingTop: own ? insets.top : 0 }}
    >
      <ScrollView
        ref={scrollRef}
        onLayout={onViewport && ((e) => onViewport(e.nativeEvent.layout.height))}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets={!below}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        contentContainerStyle={{ ...side, paddingTop: titled ? 0 : own ? spacing.sm : spacing.md, paddingBottom: spacing.xxl + (below ? 0 : bottom) }}
      >
        <View style={[column, { gap: spacing.xl }]}>
          {titled && <PageTitle title={title} action={action} spaced={own} />}
          {children}
        </View>
      </ScrollView>
      {dock}
      {footer != null && dock == null && (
        <View style={{ backgroundColor: colors.background, ...side, paddingTop: spacing.md, paddingBottom: spacing.md + bottom }}>
          <View style={[column, { gap: spacing.sm }]}>{footer}</View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** On Android a screen with a navigation bar has its title there. */
export const showsPageTitle = (headerless: boolean) => headerless || Platform.OS !== 'android';

/** `spaced` leaves the height of a navigation bar, with the page's one action in it. */
export function PageTitle({ title, action, spaced = false }: { title: string; action?: ReactNode | false; spaced?: boolean }) {
  return (
    <View>
      {spaced && (!!action || Platform.OS !== 'android') && <View style={{ minHeight: 52, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginEnd: -2 }}>{action}</View>}
      <AppText variant="title" style={{ paddingTop: spaced && !action && Platform.OS === 'android' ? spacing.lg : spacing.sm }}>{title}</AppText>
    </View>
  );
}
