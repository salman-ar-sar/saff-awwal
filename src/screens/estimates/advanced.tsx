import { usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { confirm } from '@/components/dialogs';
import { ListRow } from '@/components/list-row';
import { Segmented } from '@/components/segmented';
import { TextField } from '@/components/text-field';
import type { UserCalcChoices } from '@/core/types';
import type { CalcPatch } from '@/data/contract';
import { afterDrawn } from '@/hooks/after-drawn';
import { useLocale } from '@/i18n';
import { parseCoordinate } from '@/screens/masjid/masjid-form';
import { spacing } from '@/theme';

type IshaMode = 'auto' | 'angle' | 'interval';

/** Reads the same digits and decimal marks as a coordinate. */
const parseAngle = (text: string) => {
  const angle = parseCoordinate(text, 30);
  return angle !== null && angle >= 1 ? angle : null;
};
const parseMinutes = (text: string) => {
  const minutes = parseCoordinate(text, 300);
  return minutes !== null && minutes >= 1 && Number.isInteger(minutes) ? minutes : null;
};

/** The masjid's own angles, saved together because one without the other is easily a slip. */
export function Advanced({ choices, onSave }: { choices: UserCalcChoices; onSave: (patch: CalcPatch) => Promise<boolean> }) {
  const { t } = useLocale();
  const [saved] = useState(() => ({
    fajr: choices.fajrAngle === undefined ? '' : String(choices.fajrAngle),
    mode: (choices.isha?.mode ?? 'auto') as IshaMode,
    angle: choices.isha?.mode === 'angle' ? String(choices.isha.angle) : '',
    minutes: choices.isha?.mode === 'interval' ? String(choices.isha.minutes) : '',
  }));
  const [form, setForm] = useState(saved);
  const [open, setOpen] = useState(choices.fajrAngle !== undefined || choices.isha !== undefined);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const patch = (next: Partial<typeof saved>) => setForm((f) => ({ ...f, ...next }));

  const dirty = form.fajr.trim() !== saved.fajr || form.mode !== saved.mode
    || (form.mode === 'angle' && form.angle.trim() !== saved.angle) || (form.mode === 'interval' && form.minutes.trim() !== saved.minutes);
  usePreventRemove(dirty && !leaving, ({ repeat }) =>
    confirm({
      title: t('editor.discard.title'), body: t('form.discard.body'), destructive: true,
      confirm: t('editor.discard.confirm'), cancel: t('editor.discard.stay'),
      onConfirm: () => {
        setLeaving(true);
        afterDrawn(repeat);
      },
    }),
  );

  const fajr = parseAngle(form.fajr);
  const angle = parseAngle(form.angle);
  const minutes = parseMinutes(form.minutes);
  const badFajr = form.fajr.trim() !== '' && fajr === null;
  const badIsha = form.mode === 'angle' ? angle === null : form.mode === 'interval' && minutes === null;

  const save = async () => {
    if (badFajr || badIsha) return setTried(true);
    setSaving(true);
    await onSave({
      fajrAngle: fajr,
      isha: form.mode === 'angle' ? { mode: 'angle', angle: angle! } : form.mode === 'interval' ? { mode: 'interval', minutes: minutes! } : null,
    });
    setSaving(false);
  };
  return (
    <View style={{ gap: spacing.md }}>
      <Card divided>
        <ListRow title={t('estimates.advanced')} detail={t('estimates.advanced.detail')} chevron={open ? 'up' : 'down'} onPress={() => setOpen(!open)} />
      </Card>
      {(open || dirty) && (
        <>
          <AppText variant="label" tone="muted">{t('estimates.advanced.body')}</AppText>
          <TextField
            label={t('estimates.fajrAngle')} hint={t('estimates.fajrAngle.hint')} ltr keyboardType="decimal-pad" value={form.fajr}
            onChangeText={(value) => patch({ fajr: value })} error={tried && badFajr ? t('estimates.angle.error') : null}
          />
          <View style={{ gap: spacing.sm }}>
            <AppText variant="section">{t('estimates.isha')}</AppText>
            <Segmented
              label={t('estimates.isha')} value={form.mode} onChange={(mode) => patch({ mode })}
              choices={[
                { value: 'auto', label: t('estimates.auto') }, { value: 'angle', label: t('estimates.isha.angle') },
                { value: 'interval', label: t('estimates.isha.interval') },
              ]}
            />
          </View>
          {form.mode === 'angle' && (
            <TextField
              label={t('estimates.ishaAngle')} ltr keyboardType="decimal-pad" value={form.angle}
              onChangeText={(value) => patch({ angle: value })} error={tried && badIsha ? t('estimates.angle.error') : null}
            />
          )}
          {form.mode === 'interval' && (
            <TextField
              label={t('estimates.ishaMinutes')} ltr keyboardType="number-pad" value={form.minutes}
              onChangeText={(value) => patch({ minutes: value })} error={tried && badIsha ? t('estimates.minutes.error') : null}
            />
          )}
          <Button variant="secondary" title={t('estimates.advanced.save')} disabled={!dirty} loading={saving} onPress={save} />
        </>
      )}
    </View>
  );
}
