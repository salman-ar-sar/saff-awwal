import { useDeferredValue, useState } from 'react';
import { FlatList, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ListRow } from '@/components/list-row';
import { Sheet } from '@/components/sheet';
import { TextField } from '@/components/text-field';
import { searchCities, type City } from '@/core/place';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

/** Searches the bundled town list, which is read the first time something is typed here. */
export function CitySheet({ onPick, onUseTyped, onClose }: {
  onPick: (city: City) => void;
  /** For a place the list does not have: the text becomes the city, with no coordinates. */
  onUseTyped: (text: string) => void;
  onClose: () => void;
}) {
  const { t, list, language } = useLocale();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const found = searchCities(deferred, 40);
  const typed = deferred.trim();
  const arabic = language === 'ar';
  return (
    <Sheet visible size="full" scroll={false} title={t('masjid.place.search')} onClose={onClose}>
      <TextField
        label={t('masjid.place.field')} hint={t('masjid.place.hint')} value={query} onChangeText={setQuery}
        autoFocus autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing"
      />
      <FlatList
        style={{ flex: 1, marginHorizontal: -spacing.lg }}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        data={found}
        keyExtractor={(c) => String(c.id)}
        renderItem={({ item }) => {
          const listed = (arabic && item.nameAr) || item.name;
          const title = item.matched ?? listed;
          return (
            <ListRow
              title={title}
              // Always the region and country: one spelling can belong to several places.
              detail={list([title !== listed && listed, (arabic && item.regionAr) || item.region, (arabic && item.countryAr) || item.country])}
              onPress={() => onPick(item)}
            />
          );
        }}
        ListFooterComponent={found.length > 0 ? <AppText variant="label" tone="muted" style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>{t('masjid.place.notListed')}</AppText> : undefined}
        ListEmptyComponent={
          typed ? (
            <View style={{ padding: spacing.lg, gap: spacing.md }}>
              <AppText tone="muted">{t('masjid.place.none', { query: typed })}</AppText>
              <Button variant="secondary" title={t('masjid.place.useTyped', { query: typed })} onPress={() => onUseTyped(typed)} />
            </View>
          ) : undefined
        }
      />
    </Sheet>
  );
}
