import { useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, BackHandler, Platform, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Segmented } from '@/components/segmented';
import type { TimeGap } from '@/components/time-cell';
import { Touch } from '@/components/touch';
import { SheetHandle } from '@/components/sheet';
import { formatTime, fromPicker, readTyped } from '@/core/time';
import type { ServiceDate, WallMinutes } from '@/core/types';
import { zone } from '@/core/zone';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, touch, useColors } from '@/theme';

import type { NumberPad as Pad } from './use-number-pad';

const ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']] as const;
/** The pad cannot scroll, so its text grows only this far. The times above it grow all the way. */
const GROWTH = 1.3;
const android = Platform.OS === 'android';

/** Docked under the table, so the board and what has been typed stay in view together. */
export function NumberPad({ pad, date, estimated, gap, photo }: {
  pad: Pad;
  date: ServiceDate;
  estimated: boolean;
  gap: TimeGap | null;
  /** The part of a scanned board this time is on. */
  photo?: ReactNode;
}) {
  const { t, list, language, formatDate } = useLocale();
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const display = useRef<ViewInstance>(null);
  const { field, clock, asked, problem } = pad;

  const clockText = (at: WallMinutes) => formatTime(((at % 1440) + 1440) % 1440, { lang: language, clock });
  const typed = readTyped(pad.digits, clock);
  const minutes = pad.mode === 'gap';
  const at = pad.preview === undefined ? null : clockText(pad.preview);
  const spoken = minutes ? list([pad.digits ? t('time.gap.spoken', { count: Number(pad.digits) }) : t('time.empty'), at]) : typed.kind === 'time'
    ? clockText(fromPicker({ hour: typed.hour, minute: typed.minute, period: pad.period }))
    : typed.kind === 'empty' ? t('time.empty') : [...pad.digits].join(' ');
  const guess = estimated && pad.untouched;
  const gapText = minutes ? at : gap && t(gap.from === 'adhan' ? 'time.gap.spoken' : 'time.gap.khutbah', { count: gap.minutes });
  const problemText = problem && t(`picker.${problem}`);
  const question = asked && t('picker.night.title', { time: clockText(asked.same) });

  // On opening and on Next, a screen reader starts from the name of the field, not from where the last key was.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (display.current) AccessibilityInfo.sendAccessibilityEvent(display.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, [field]);
  useAnnounce(!pad.untouched && !question && !problemText && spoken);
  useAnnounce(problemText);
  useAnnounce(question);

  const back = asked ? pad.retype : () => pad.goTo('close');
  const onBack = useRef(back);
  useEffect(() => {
    onBack.current = back;
  });
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack.current();
      return true;
    });
    return () => listener.remove();
  }, []);

  return (
    <View
      onAccessibilityEscape={back}
      style={[
        {
          backgroundColor: colors.dock, borderTopStartRadius: radius.sheet, borderTopEndRadius: radius.sheet,
          boxShadow: `0 ${android ? '-1px 6px' : '-8px 30px'} ${colors.dockShade}`, paddingHorizontal: spacing.lg, paddingTop: android ? 0 : spacing.lg, paddingBottom: spacing.md + bottom,
        },
        continuous,
      ]}
    >
      {android && <SheetHandle />}
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing.md }}>
        {photo}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: android ? 0 : 6 }}>
          <View
            ref={display}
            accessible
            accessibilityLabel={list([t(`field.${field}`), spoken, guess && t('time.estimate'), !minutes && gapText, problemText])}
            accessibilityLiveRegion="polite"
            style={{ flex: 1 }}
          >
            <AppText variant="bodyStrong" maxFontSizeMultiplier={GROWTH} numberOfLines={1}>{t(`field.${field}`)}</AppText>
            {/* Clock digits run left to right in Arabic too. */}
            <View style={{ alignSelf: 'flex-start', direction: 'ltr' }}>
              <AppText variant="padTime" tone={problem ? 'danger' : guess ? 'estimate' : pad.digits ? 'default' : 'muted'} maxFontSizeMultiplier={1}>{minutes ? t('time.gap', { count: pad.text }) : pad.text}</AppText>
              {guess && <View style={{ borderBottomWidth: 2.5, borderStyle: 'dashed', borderColor: colors.estimate }} />}
            </View>
            <AppText variant="label" tone={problemText ? 'danger' : guess ? 'estimate' : 'muted'} maxFontSizeMultiplier={GROWTH} style={{ minHeight: 20 }}>
              {problemText ?? (guess ? t('time.estimate') : gapText) ?? ''}
            </AppText>
          </View>
          {clock === '12h' && !asked && !minutes && (
            <View style={{ width: android ? 136 : 124 }}>
              <Segmented
                fixed
                label={t('picker.period')}
                choices={[{ value: 'am', label: t('picker.am') }, { value: 'pm', label: t('picker.pm') }]}
                value={pad.period}
                onChange={pad.choose}
              />
            </View>
          )}
        </View>

        {pad.mode && !asked && (
          <Segmented
            fixed label={t('picker.mode')} value={pad.mode} onChange={pad.setMode}
            choices={[{ value: 'time', label: t('picker.mode.time') }, { value: 'gap', label: t('picker.mode.gap') }]}
          />
        )}

        {asked ? (
          <View style={{ gap: spacing.sm }}>
            <AppText variant="bodyStrong" maxFontSizeMultiplier={GROWTH} accessibilityLiveRegion="polite">{question}</AppText>
            <Button variant="secondary" maxScale={GROWTH} title={t('picker.night.next', { date: formatDate(zone.addDays(date, 1)) })} onPress={() => pad.answer(asked.next)} />
            {/* When the early-morning reading cannot be right, the likely meant PM time takes its place. */}
            {asked.evening !== undefined ? (
              <Button
                variant="secondary" maxScale={GROWTH}
                title={t('picker.night.evening', { time: clockText(asked.evening), date: formatDate(date) })}
                onPress={() => pad.answer(asked.evening!)}
              />
            ) : (
              <Button variant="secondary" maxScale={GROWTH} title={t('picker.night.same', { date: formatDate(date) })} onPress={() => pad.answer(asked.same)} />
            )}
            <Button variant="secondary" compact maxScale={GROWTH} title={t('picker.night.retype')} onPress={pad.retype} style={{ alignSelf: 'center' }} />
          </View>
        ) : (
          <>
            {guess && <Button variant="secondary" compact maxScale={GROWTH} title={t('picker.estimate.confirm')} onPress={pad.confirmEstimate} />}
            <View style={{ gap: 6, direction: 'ltr' }}>
              {ROWS.map((row) => (
                <View key={row[0]} style={{ flexDirection: 'row', gap: 6 }}>
                  {row.map((digit) => <Key key={digit} label={digit} onPress={() => pad.type(digit)} />)}
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Key label={t('picker.clear')} plain onPress={pad.clear}>
                  <AppText variant="bodyStrong" maxFontSizeMultiplier={GROWTH} numberOfLines={1}>{t('picker.clear')}</AppText>
                </Key>
                <Key label="0" onPress={() => pad.type('0')} />
                <Key label={t('picker.erase')} plain onPress={pad.erase}><Icon name="backspace" size={24} /></Key>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                variant={pad.next ? 'secondary' : 'primary'} maxScale={GROWTH} title={t('picker.done')} onPress={() => pad.goTo('close')}
                tight style={{ flex: 2 }}
              />
              {pad.next && (
                <Button
                  maxScale={GROWTH} title={t('picker.next', { field: t(`field.${pad.next}`) })} onPress={() => pad.goTo(pad.next!)}
                  tight style={{ flex: 5 }}
                />
              )}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Key({ label, plain = false, onPress, children }: { label: string; plain?: boolean; onPress: () => void; children?: ReactNode }) {
  const colors = useColors();
  return (
    <Touch
      // Lets VoiceOver users type by touching and lifting, as on the phone's own keyboard.
      accessibilityRole="keyboardkey"
      accessibilityLabel={label}
      onPress={onPress}
      frame={[
        { flex: 1, minHeight: android ? 50 : touch, borderRadius: android ? radius.lg : radius.md, backgroundColor: plain ? undefined : colors.key },
        continuous,
      ]}
      style={{ alignItems: 'center', justifyContent: 'center' }}
      pressed={{ backgroundColor: colors.sunken }}
    >
      {children ?? <AppText variant="key" maxFontSizeMultiplier={GROWTH}>{label}</AppText>}
    </Touch>
  );
}
