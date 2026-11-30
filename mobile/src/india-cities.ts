export const cities = [
  { id: 'hyderabad', name: 'Hyderabad', state: 'Telangana' },
  { id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka' },
  { id: 'mumbai', name: 'Mumbai', state: 'Maharashtra' },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu' },
  { id: 'new-delhi', name: 'New Delhi', state: 'Delhi' },
] as const;

export type City = typeof cities[number]['id'];

export function readCity(value: unknown): City | undefined {
  return cities.find(city => city.id === value)?.id;
}

export function cityInfo(value: City) {
  return cities.find(city => city.id === value)!;
}
