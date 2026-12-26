import { Platform, Pressable, useWindowDimensions, View } from 'react-native';

import { continuous, radius, spacing, stackAtFontScale, touch, useColors } from '@/theme';

import { AppText } from './app-text';
import { ChoiceList, type Choice } from './choice-list';
import { Touch } from './touch';

interface SegmentedProps<T extends string> {
  label: string;
  choices: readonly Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** For AM and PM in the number pad, which has no room to become a list. */
  fixed?: boolean;
}

const CAPSULE = 24;

/** A short choice side by side. At large text sizes the words no longer fit, so it becomes a list. */
export function Segmented<T extends string>({ label, choices, value, onChange, fixed = false }: SegmentedProps<T>) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  if (!fixed && fontScale >= stackAtFontScale) return <ChoiceList label={label} choices={choices} value={value} onChange={onChange} />;
  const words = (choice: Choice<T>, tone: 'default' | 'muted' | 'onAccent') => (
    <AppText
      variant="section" accessibilityRole="none" tone={tone} numberOfLines={1} adjustsFontSizeToFit
      minimumFontScale={0.8} maxFontSizeMultiplier={fixed ? 1.35 : undefined} style={{ textAlign: 'center' }}
    >
      {choice.label}
    </AppText>
  );
  if (Platform.OS === 'android') {
    // Joined buttons, as Material draws them: the chosen one is a filled capsule.
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', gap: spacing.joint }}>
        {choices.map((choice, i) => {
          const checked = choice.value === value;
          const start = checked || i === 0 ? CAPSULE : radius.sm;
          const end = checked || i === choices.length - 1 ? CAPSULE : radius.sm;
          return (
            <Touch
              key={choice.value} accessibilityRole="radio" accessibilityLabel={choice.label} accessibilityState={{ checked }}
              onPress={() => onChange(choice.value)} ink={checked ? 'onAccent' : 'text'}
              frame={{
                flex: 1, minHeight: touch, backgroundColor: checked ? colors.accent : undefined,
                borderWidth: checked ? 0 : 1.5, borderColor: colors.control,
                borderTopStartRadius: start, borderBottomStartRadius: start, borderTopEndRadius: end, borderBottomEndRadius: end,
              }}
              style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}
            >
              {words(choice, checked ? 'onAccent' : 'default')}
            </Touch>
          );
        })}
      </View>
    );
  }
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[{ flexDirection: 'row', backgroundColor: colors.sunken, borderRadius: radius.md, padding: 3 }, continuous]}
    >
      {choices.map((choice) => {
        const checked = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="radio"
            accessibilityLabel={choice.label}
            accessibilityState={{ checked }}
            onPress={() => onChange(choice.value)}
            hitSlop={{ top: 3, bottom: 3 }}
            style={[
              { flex: 1, minHeight: touch - 6, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
              continuous,
              checked && { backgroundColor: colors.segment, boxShadow: '0 1px 3px rgba(0, 0, 0, 0.16)' },
            ]}
          >
            {words(choice, checked ? 'default' : 'muted')}
          </Pressable>
        );
      })}
    </View>
  );
}
