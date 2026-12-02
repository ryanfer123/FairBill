import { useState } from 'react';
import { Keyboard, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { money } from './api';
import { CityChoices } from './city-choices';
import { accountUser } from './cloud-auth';
import { cityInfo, readCity, type City } from './india-cities';
import { publishedPricesNeedRecheck, searchPublishedPrices } from './published-prices';
import { ReviewArt } from './review-art';
import { useAdvancedReview } from './review-display';
import { useFairBillTheme } from './theme';
import { Badge, Button, Card, Divider, Input, Message, SectionHeader, Sheet } from './ui';

export function PreTreatmentPrices({ onClose }: { onClose: () => void }) {
  const { ui } = useFairBillTheme();
  const advanced = useAdvancedReview();
  const [city, setCity] = useState<City | undefined>(() => readCity(accountUser()?.user_metadata?.home_city));
  const [selectingCity, setSelectingCity] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const rates = city ? searchPublishedPrices(city, query) : [];
  const needsRecheck = publishedPricesNeedRecheck();

  return <Sheet title="Compare test prices" onClose={onClose}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
      {!!error && <Message text={error} onClose={() => setError('')} />}
      <Card tone="tonal">
        <View style={ui.row}>
          <View style={ui.grow}>
            <Text style={ui.label}>Before you book</Text>
            <Text style={ui.small}>Check what each provider’s rate includes.</Text>
          </View>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ReviewArt name="price-check" size={58} />
          </View>
        </View>
        <Divider />
        <Button label={city ? `City: ${cityInfo(city).name}` : 'Choose treatment city'}
          icon={selectingCity ? 'chevron-up' : 'chevron-down'} tone="light"
          onPress={() => {
            Keyboard.dismiss();
            setSelectingCity(open => !open);
          }} />
        {selectingCity && <CityChoices value={city} onChange={selected => {
          setCity(selected);
          setSelectingCity(false);
        }} />}
        {city && !selectingCity && <Input label="Test or provider" placeholder="e.g. CBC or HbA1c"
          value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false}
          returnKeyType="search" maxLength={80} />}
      </Card>
      {city && !selectingCity && <View style={ui.stack} accessibilityLiveRegion="polite">
        <SectionHeader>{rates.length ? 'Published rates' : 'No matching rates'}</SectionHeader>
        {!rates.length && <Text style={ui.body}>Try another test, provider or city.</Text>}
        {rates.length > 0 && needsRecheck && <Badge tone="amber">Prices need rechecking</Badge>}
      </View>}
      {city && !selectingCity && rates.map(rate => <Card key={`${rate.provider}-${rate.service}`}>
        <View style={styles.rateRow}>
          <View style={styles.rateLabel}>
            <Text accessibilityRole="header" style={ui.label}>{rate.provider}</Text>
            <Text style={ui.small}>{rate.name}</Text>
          </View>
          {!needsRecheck && <Text style={[ui.money, styles.rate]}>{money(rate.amount)}</Text>}
        </View>
        <Text style={ui.small}>{rate.setting}</Text>
        {advanced && <>
          <Divider />
          <Text style={ui.small}>{`Published as ${rate.listing}`}</Text>
          <Text style={ui.small}>{`Checked ${rate.verifiedOn}`}</Text>
        </>}
        {needsRecheck && <Text style={ui.small}>Check the provider’s current price.</Text>}
        <Button label="View published price" icon="external-link" tone="ghost" onPress={() => {
          void Linking.openURL(rate.source).catch(() => setError('Could not open the provider’s rate page.'));
        }} />
      </Card>)}
    </ScrollView>
  </Sheet>;
}


const styles = StyleSheet.create({
  rateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  rateLabel: { flexGrow: 1, flexBasis: 145, flexShrink: 1 },
  rate: { fontSize: 22, lineHeight: 28 },
});
