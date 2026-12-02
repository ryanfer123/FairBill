import { cityInfo, type City } from './india-cities';

const verifiedOn = '2026-12-02';
const reviewAfter = '2027-01-01';

const services = {
  cbc: { name: 'Complete blood count (CBC)', terms: 'full blood count haemogram hemogram fbc' },
  hba1c: { name: 'HbA1c', terms: 'a1c glycated haemoglobin glycosylated hemoglobin' },
  'ct-brain': { name: 'CT brain', terms: 'head ct scan' },
  'chest-xray': { name: 'Chest X-ray', terms: 'chest xray radiograph' },
  ecg: { name: 'ECG', terms: 'electrocardiogram ekg' },
} as const;

type Service = keyof typeof services;

type PublishedPrice = {
  city: City;
  service: Service;
  amount: number;
  provider: string;
  setting: string;
  listing: string;
  source: string;
};

const apolloRates = [
  ['hyderabad', 39500], ['bengaluru', 42500], ['mumbai', 36500], ['chennai', 39500], ['new-delhi', 35000],
] as const satisfies readonly (readonly [City, number])[];

const hospitalRates = [
  ['cbc', 36000, 'Complete Blood Count (CBC)'],
  ['hba1c', 69000, 'HBA1C'],
  ['ct-brain', 600000, 'CT Brain'],
  ['chest-xray', 60000, 'X-Ray Chest'],
  ['ecg', 37000, 'ECG'],
] as const satisfies readonly (readonly [Service, number, string])[];

const prices: readonly PublishedPrice[] = [
  ...hospitalRates.map(([service, amount, listing]) => ({
    city: 'mumbai' as const, service, amount, listing,
    provider: 'Head and Neck Cancer Institute of India', setting: 'Hospital outpatient tariff',
    source: 'https://hncii.org/room-tariff',
  })),
  ...apolloRates.map(([city, amount]) => ({
    city, amount, service: 'cbc' as const, listing: 'Complete Blood Count (CBC) Test',
    provider: 'Apollo Diagnostics', setting: 'Lab city price',
    source: 'https://apollodiagnostics.in/tests/complete-blood-count-cbc',
  })),
  ...(['mumbai', 'hyderabad'] as const).map(city => ({
    city, service: 'cbc' as const, amount: 25000, listing: 'Complete Blood Count (CBC), Z021',
    provider: 'Dr Lal PathLabs', setting: 'Lab home collection listing',
    source: `https://www.lalpathlabs.com/test/pathology/complete-blood-count/${city}`,
  })),
  {
    city: 'mumbai', service: 'hba1c', amount: 54000, listing: 'HbA1c, B080',
    provider: 'Dr Lal PathLabs', setting: 'Lab online listing',
    source: 'https://www.lalpathlabs.com/test/pathology/hba1c/mumbai',
  },
];

function words(text: string) {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function searchPublishedPrices(city: City, query: string) {
  const queryWords = words(query);
  if (query.trim() && queryWords.length === 0) return [];
  const terms = queryWords.filter(word => !['test', 'tests', 'price', 'prices', 'cost', 'rate', 'rates'].includes(word));
  return prices.filter(rate => {
    if (rate.city !== city) return false;
    const service = services[rate.service];
    const index = words(`${service.name} ${service.terms} ${rate.provider} ${rate.listing} ${cityInfo(rate.city).name}`);
    return terms.every(term => index.some(word => word.startsWith(term)));
  }).map(rate => ({
    ...rate,
    name: services[rate.service].name,
    verifiedOn,
  }));
}

export function publishedPricesNeedRecheck(today = new Date().toISOString().slice(0, 10)) {
  return today < verifiedOn || today >= reviewAfter;
}
