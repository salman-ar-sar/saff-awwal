import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { ListRow } from '@/components/list-row';
import { Sheet } from '@/components/sheet';
import { TextField } from '@/components/text-field';
import { isValid, listZones } from '@/core/zone';
import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

import { zoneName } from './zone-name';

const plain = (s: string) => s.toLowerCase().replace(/[_/,]+/g, ' ').trim();

export function TimezoneSheet({ deviceZone, onPick, onClose }: { deviceZone: string | null; onPick: (tz: string) => void; onClose: () => void }) {
  const { t } = useLocale();
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [unusable, setUnusable] = useState(false);
  const zones = useMemo(() => listZones().map((tz) => ({ tz, search: plain(tz), ...zoneName(tz) })), []);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = words.length === 0 ? zones : zones.filter((z) => words.every((w) => z.search.includes(w)));
  // The bundled list can name a zone this phone does not know. Never save one the app cannot use.
  const pick = (tz: string) => (isValid(tz) ? onPick(tz) : setUnusable(true));
  return (
    <Sheet visible size="full" scroll={false} title={t('masjid.timezone.choose')} onClose={onClose}>
      <TextField
        label={t('masjid.timezone.search')} value={query} onChangeText={setQuery} ltr
        error={unusable ? t('masjid.timezone.unusable') : null}
        autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing"
      />
      <FlatList
        style={{ flex: 1, marginHorizontal: -spacing.lg }}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        data={found}
        keyExtractor={(z) => z.tz}
        ListHeaderComponent={
          deviceZone && words.length === 0 ? (
            <View style={{ backgroundColor: colors.accentSoft }}>
              <ListRow title={zoneName(deviceZone).city} detail={t('masjid.timezone.device')} onPress={() => pick(deviceZone)} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={<AppText tone="muted" style={{ padding: spacing.lg }}>{t('masjid.timezone.none', { query })}</AppText>}
        ItemSeparatorComponent={() => <View style={{ height: 1, marginStart: spacing.lg, backgroundColor: colors.line }} />}
        renderItem={({ item }) => <ListRow title={item.city} detail={item.region} onPress={() => pick(item.tz)} />}
      />
    </Sheet>
  );
}
