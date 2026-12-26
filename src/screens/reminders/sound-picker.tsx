import { useState } from 'react';
import { View } from 'react-native';

import type { ImportProblem } from '@/alerts/custom-sounds';
import { Card } from '@/components/card';
import { ChoiceList } from '@/components/choice-list';
import { ErrorText } from '@/components/error-text';
import { ListRow } from '@/components/list-row';
import type { Sound } from '@/data/contract';
import { useStore } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { adhanReady } from './alert-words';
import { addOwnSound } from './own-sounds';

/** Silent, the soft bell, the Adhan once there is one, and the user's own. A new sound is chosen as soon as it is added. */
export function SoundPicker({ value, own, fajr = false, onChange }: { value: string | null; own: Sound[]; fajr?: boolean; onChange: (key: string) => void }) {
  const { t } = useLocale();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ImportProblem | null>(null);
  const adhan = fajr ? 'adhanFajr' as const : 'adhan' as const;
  const ready = adhanReady(adhan);

  const add = async () => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    const added = await addOwnSound(store, t('reminders.sound.untitled'));
    setBusy(false);
    if (!added) return;
    if ('problem' in added) return setProblem(added.problem);
    onChange(`custom:${added.id}`);
  };
  return (
    <View style={{ gap: spacing.md }}>
      <ChoiceList
        label={t('reminders.sound')} value={value} onChange={onChange}
        choices={[
          ...(['silent', 'beep'] as const).map((key) => ({ value: key as string, label: t(`alert.sound.${key}`) })),
          // Chosen on a phone that had it, or in a backup: it still has to show as what is chosen.
          ...(ready || value === 'adhan' ? [{ value: 'adhan', label: t(`alert.sound.${adhan}`), detail: ready ? null : t('reminders.sound.unavailable.now') }] : []),
          ...own.map((sound) => ({ value: `custom:${sound.id}`, label: sound.title })),
        ]}
      />
      <Card divided>
        {!ready && value !== 'adhan' && <ListRow title={t(`alert.sound.${adhan}`)} detail={t('reminders.sound.unavailable')} />}
        <ListRow icon="add" title={t('reminders.sound.add')} detail={t('reminders.sound.add.detail')} chevron={false} busy={busy} onPress={add} />
      </Card>
      {problem && <ErrorText>{t(`reminders.sound.${problem}`)}</ErrorText>}
    </View>
  );
}
