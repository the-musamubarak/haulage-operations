export interface City { city: string; state: string; lat: number; lng: number }
export const CITY_LIST: City[] = [
  ['Ibadan', 'Oyo', 7.38, 3.95], ['Abeokuta', 'Ogun', 7.16, 3.35], ['Ilorin', 'Kwara', 8.5, 4.55], ['Osogbo', 'Osun', 7.77, 4.56], ['Akure', 'Ondo', 7.25, 5.19], ['Benin City', 'Edo', 6.34, 5.63], ['Asaba', 'Delta', 6.2, 6.73], ['Onitsha', 'Anambra', 6.14, 6.79],
  ['Enugu', 'Enugu', 6.45, 7.5], ['Owerri', 'Imo', 5.48, 7.03], ['Aba', 'Abia', 5.11, 7.37], ['Uyo', 'Akwa Ibom', 5.04, 7.93], ['Calabar', 'Cross River', 4.95, 8.33], ['Makurdi', 'Benue', 7.73, 8.52], ['Lokoja', 'Kogi', 7.8, 6.74], ['Abuja', 'FCT', 9.06, 7.49],
  ['Minna', 'Niger', 9.61, 6.55], ['Jos', 'Plateau', 9.92, 8.89], ['Kaduna', 'Kaduna', 10.52, 7.44], ['Zaria', 'Kaduna', 11.08, 7.72], ['Kano', 'Kano', 12.0, 8.52], ['Katsina', 'Katsina', 12.99, 7.6], ['Sokoto', 'Sokoto', 13.06, 5.24], ['Gusau', 'Zamfara', 12.17, 6.66],
  ['Bauchi', 'Bauchi', 10.31, 9.84], ['Gombe', 'Gombe', 10.29, 11.17], ['Yola', 'Adamawa', 9.2, 12.48], ['Maiduguri', 'Borno', 11.85, 13.16], ['Lafia', 'Nasarawa', 8.49, 8.52], ['Jalingo', 'Taraba', 8.89, 11.36], ['Birnin Kebbi', 'Kebbi', 12.45, 4.2], ['Damaturu', 'Yobe', 11.75, 11.96],
  ['Port Harcourt', 'Rivers', 4.78, 7.0], ['Lagos', 'Lagos', 6.45, 3.36], ['Warri', 'Delta', 5.52, 5.75],
].map(([city, state, lat, lng]) => ({ city, state, lat, lng }) as City)
