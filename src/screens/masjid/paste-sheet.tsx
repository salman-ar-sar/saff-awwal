import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { TextField } from '@/components/text-field';
import type { Point } from '@/core/place';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, useColors } from '@/theme';

import type { PasteReading } from './use-masjid-form';

/** Further than this from the town that was chosen is worth a second look. It can still be used. */
const FAR_KM = 50;
const kilometres = (km: number) => (km < 10 ? Math.max(0.1, km).toFixed(1) : String(Math.round(km)));

/** Reads what is pasted as soon as it arrives, and says where it is before anything on the form changes. */
export function PasteSheet({ read, onUse, onClose }: { read: (text: string) => PasteReading; onUse: (point: Point) => void; onClose: () => void }) {
  const { t, list } = useLocale();
  const colors = useColors();
  const [text, setText] = useState('');
  const reading = text.trim() ? read(text) : null;
  const point = reading?.problem === null ? reading : null;
  const problem = reading?.problem ? t(`masjid.paste.${reading.problem}`) : null;
  const where = point && (point.from
    ? t('masjid.paste.distance', { distance: kilometres(point.from.km), town: point.from.town })
    : `${point.latitude}, ${point.longitude}`);
  const far = !!point?.from && point.from.km > FAR_KM;
  useAnnounce(problem ?? (where && list([where, t('masjid.paste.check')])));

  return (
    <Sheet visible title={t('masjid.paste.open')} onClose={onClose}>
      <AppText variant="label" tone="muted">{t('masjid.paste.body')}</AppText>
      <View style={[{ borderRadius: radius.lg, overflow: 'hidden' }, continuous]}>
        <TextField
          large multiline ltr autoFocus outlined={!!problem} label={t('masjid.paste.label')} value={text} onChangeText={setText}
          autoCorrect={false} autoCapitalize="none" spellCheck={false}
          end={text !== '' && <Button compact variant="secondary" title={t('picker.clear')} onPress={() => setText('')} style={{ marginBottom: spacing.sm }} />}
        />
      </View>
      {reading && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.xs }}>
          <Icon name={problem ? 'warn' : 'check'} color={problem ? colors.danger : far ? colors.warning : colors.accent} />
          <View style={{ flex: 1 }}>
            {problem ? <AppText variant="label" tone="danger">{problem}</AppText> : (
              <>
                {/* Coordinates read left to right in Arabic too; the sentence with a town does not. */}
                <AppText variant="section" accessibilityRole="none" tone={far ? 'warning' : 'default'} style={!point?.from && { writingDirection: 'ltr' }}>{where}</AppText>
                <AppText variant="label" tone="muted">{t('masjid.paste.check')}</AppText>
              </>
            )}
          </View>
        </View>
      )}
      <View style={{ gap: spacing.xs }}>
        <Button title={t('masjid.paste.use')} disabled={!point} onPress={() => point && onUse(point)} />
        <Button variant="quiet" title={t('action.cancel')} onPress={onClose} />
      </View>
    </Sheet>
  );
}
