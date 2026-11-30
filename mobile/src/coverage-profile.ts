import * as SecureStore from 'expo-secure-store';
import type { Answer, Answers } from './india-coverage';

export type CoverageProfile = { birthday: string; ayushman?: Answer; esi?: Answer };
export const emptyCoverageProfile: CoverageProfile = { birthday: '' };
const storageKey = (accountId: string) => `fairbill.coverage-profile.${accountId}`;

export function formatBirthday(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

export function ageFromBirthday(value: string, today = new Date()): number | undefined {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return undefined;
  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(3, 5));
  const year = Number(value.slice(6));
  const birthday = new Date(year, month - 1, day);
  if (birthday.getFullYear() !== year || birthday.getMonth() !== month - 1 || birthday.getDate() !== day) return undefined;
  const beforeBirthday = today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day);
  const age = today.getFullYear() - year - Number(beforeBirthday);
  return age >= 0 && age <= 125 ? age : undefined;
}

function answer(value: unknown): Answer | undefined {
  return value === 'yes' || value === 'no' || value === 'unsure' ? value : undefined;
}

export async function loadCoverageProfile(accountId: string): Promise<CoverageProfile> {
  const raw = await SecureStore.getItemAsync(storageKey(accountId));
  if (!raw) return emptyCoverageProfile;
  try {
    const stored = JSON.parse(raw);
    return {
      birthday: typeof stored?.birthday === 'string' && ageFromBirthday(stored.birthday) !== undefined ? stored.birthday : '',
      ayushman: answer(stored?.ayushman),
      esi: answer(stored?.esi),
    };
  } catch { return emptyCoverageProfile; }
}

export function coverageProfileAnswers(profile: CoverageProfile): Answers {
  const age = ageFromBirthday(profile.birthday);
  return {
    senior: age === undefined ? undefined : age >= 70 ? 'yes' : 'no',
    ayushman: profile.ayushman,
    esi: profile.esi,
  };
}

export async function saveCoverageProfile(accountId: string, profile: CoverageProfile) {
  if (profile.birthday && ageFromBirthday(profile.birthday) === undefined) throw new Error('Enter a valid date of birth in DD/MM/YYYY format.');
  if (!profile.birthday && !profile.ayushman && !profile.esi) {
    await clearCoverageProfile(accountId);
  } else {
    await SecureStore.setItemAsync(storageKey(accountId), JSON.stringify(profile));
  }
}

export function clearCoverageProfile(accountId: string) {
  return SecureStore.deleteItemAsync(storageKey(accountId));
}
