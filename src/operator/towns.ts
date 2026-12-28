import type { Place } from "./placenames.ts";
import { sound } from "./sound.ts";

/**
 * Where India's bigger towns are. Everybody means the town and not a village of the same name,
 * and nobody should wait for three address services before the weather of Guntur is opened.
 */
const TOWNS: Record<string, string> = {
  "Andhra Pradesh":
    "Visakhapatnam 17.69 83.22, Vijayawada 16.51 80.65, Guntur 16.31 80.44, Tirupati 13.63 79.42, Kurnool 15.83 78.04, Nellore 14.44 79.99, Rajahmundry 17.00 81.80, Kakinada 16.99 82.25, Kadapa 14.47 78.82, Anantapur 14.68 77.60, Chittoor 13.22 79.10, Ongole 15.50 80.05, Eluru 16.71 81.10, Srikakulam 18.30 83.90, Vizianagaram 18.11 83.40, Machilipatnam 16.19 81.14, Madanapalle 13.55 78.50, Hindupur 13.83 77.49, Tenali 16.24 80.64, Proddatur 14.75 78.55, Nandyal 15.48 78.48, Adoni 15.63 77.27, Bhimavaram 16.54 81.52, Amalapuram 16.58 82.01, Narasaraopet 16.24 80.05, Amaravati 16.51 80.52, Puttaparthi 14.17 77.81, Rayachoti 14.06 78.75",
  Telangana:
    "Hyderabad 17.39 78.49, Secunderabad 17.44 78.50, Warangal 17.97 79.59, Karimnagar 18.44 79.13, Nizamabad 18.67 78.09, Khammam 17.25 80.15, Nalgonda 17.06 79.27, Mahbubnagar 16.74 77.99, Adilabad 19.67 78.53, Ramagundam 18.76 79.48, Suryapet 17.14 79.62, Siddipet 18.10 78.85",
  Karnataka:
    "Bengaluru 12.97 77.59, Mysuru 12.30 76.64, Hubballi 15.36 75.12, Mangaluru 12.91 74.86, Belagavi 15.85 74.50, Kalaburagi 17.33 76.83, Davanagere 14.46 75.92, Ballari 15.14 76.92, Shivamogga 13.93 75.57, Vijayapura 16.83 75.71, Tumakuru 13.34 77.10, Raichur 16.21 77.36, Bidar 17.91 77.52, Hassan 13.00 76.10, Udupi 13.34 74.75, Kolar 13.14 78.13",
  "Tamil Nadu":
    "Chennai 13.08 80.27, Coimbatore 11.02 76.96, Madurai 9.93 78.12, Tiruchirappalli 10.79 78.70, Salem 11.66 78.15, Tirunelveli 8.73 77.70, Vellore 12.92 79.13, Erode 11.34 77.72, Thoothukudi 8.76 78.13, Thanjavur 10.79 79.14, Dindigul 10.37 77.98, Kanchipuram 12.83 79.70, Nagercoil 8.18 77.43, Karur 10.96 78.08, Udhagamandalam 11.41 76.70",
  Kerala:
    "Thiruvananthapuram 8.52 76.94, Kochi 9.97 76.28, Kozhikode 11.25 75.78, Thrissur 10.53 76.21, Kollam 8.89 76.61, Palakkad 10.79 76.65, Alappuzha 9.50 76.34, Kottayam 9.59 76.52, Kannur 11.87 75.37",
  Maharashtra:
    "Mumbai 19.08 72.88, Pune 18.52 73.86, Nagpur 21.15 79.09, Nashik 20.00 73.79, Solapur 17.66 75.91, Kolhapur 16.70 74.24, Amravati 20.93 77.75, Nanded 19.16 77.31, Akola 20.71 77.00, Jalgaon 21.01 75.56, Latur 18.40 76.56, Ahmednagar 19.09 74.74, Satara 17.68 74.00, Sangli 16.85 74.58",
  Gujarat:
    "Ahmedabad 23.02 72.57, Surat 21.17 72.83, Vadodara 22.31 73.18, Rajkot 22.30 70.80, Bhavnagar 21.76 72.15, Jamnagar 22.47 70.06, Junagadh 21.52 70.46, Gandhinagar 23.22 72.65, Bhuj 23.24 69.67",
  Rajasthan:
    "Jaipur 26.91 75.79, Jodhpur 26.24 73.02, Udaipur 24.58 73.71, Kota 25.21 75.86, Ajmer 26.45 74.64, Bikaner 28.02 73.31, Alwar 27.55 76.63, Jaisalmer 26.92 70.91, Bharatpur 27.22 77.49, Pokaran 26.92 71.92",
  "Uttar Pradesh":
    "Lucknow 26.85 80.95, Kanpur 26.45 80.33, Varanasi 25.32 82.97, Agra 27.18 78.01, Prayagraj 25.44 81.85, Meerut 28.98 77.71, Ghaziabad 28.67 77.45, Noida 28.54 77.39, Gorakhpur 26.76 83.37, Bareilly 28.37 79.43, Aligarh 27.90 78.09, Moradabad 28.84 78.77, Jhansi 25.45 78.57, Ayodhya 26.79 82.19, Mathura 27.49 77.67, Rampur 28.80 79.03",
  Bihar:
    "Patna 25.59 85.14, Gaya 24.79 85.00, Muzaffarpur 26.12 85.36, Bhagalpur 25.24 86.97, Darbhanga 26.15 85.90, Purnia 25.78 87.48",
  "Madhya Pradesh":
    "Bhopal 23.26 77.41, Indore 22.72 75.86, Jabalpur 23.18 79.94, Gwalior 26.22 78.18, Ujjain 23.18 75.78, Sagar 23.84 78.74, Rewa 24.53 81.30, Satna 24.58 80.83",
  "West Bengal":
    "Kolkata 22.57 88.36, Howrah 22.59 88.31, Siliguri 26.73 88.40, Durgapur 23.55 87.29, Asansol 23.69 86.98, Darjeeling 27.04 88.26",
  Odisha:
    "Bhubaneswar 20.30 85.82, Cuttack 20.46 85.88, Puri 19.81 85.83, Rourkela 22.26 84.85, Sambalpur 21.47 83.97, Berhampur 19.31 84.79",
  Punjab:
    "Ludhiana 30.90 75.86, Amritsar 31.63 74.87, Jalandhar 31.33 75.58, Patiala 30.34 76.39, Bathinda 30.21 74.95",
  Haryana:
    "Gurugram 28.46 77.03, Faridabad 28.41 77.31, Hisar 29.15 75.72, Rohtak 28.90 76.61, Karnal 29.69 76.99, Panipat 29.39 76.97, Ambala 30.38 76.78",
  Jharkhand: "Ranchi 23.34 85.31, Jamshedpur 22.80 86.20, Dhanbad 23.80 86.43, Bokaro 23.67 86.15",
  Chhattisgarh: "Raipur 21.25 81.63, Bilaspur 22.08 82.14, Durg 21.19 81.28",
  Uttarakhand: "Dehradun 30.32 78.03, Haridwar 29.95 78.16, Nainital 29.38 79.46",
  "Himachal Pradesh": "Shimla 31.10 77.17, Manali 32.24 77.19, Dharamshala 32.22 76.32",
  Assam: "Guwahati 26.14 91.74, Dibrugarh 27.47 94.91, Silchar 24.83 92.78",
  "Jammu and Kashmir": "Srinagar 34.08 74.80, Jammu 32.73 74.87",
  Delhi: "Delhi 28.65 77.22, New Delhi 28.61 77.21",
  Goa: "Panaji 15.49 73.83, Margao 15.28 73.96",
  Chandigarh: "Chandigarh 30.73 76.78",
  Puducherry: "Puducherry 11.94 79.81",
};

/** Old names and other ways to write them. */
const ALSO: Record<string, string> = {
  ooty: "Udhagamandalam",
  pokhran: "Pokaran",
  pokharan: "Pokaran",
  udagamandalam: "Udhagamandalam",
  bangalore: "Bengaluru",
  mysore: "Mysuru",
  mangalore: "Mangaluru",
  hubli: "Hubballi",
  belgaum: "Belagavi",
  gulbarga: "Kalaburagi",
  bellary: "Ballari",
  shimoga: "Shivamogga",
  bijapur: "Vijayapura",
  tumkur: "Tumakuru",
  davangere: "Davanagere",
  madras: "Chennai",
  trichy: "Tiruchirappalli",
  tuticorin: "Thoothukudi",
  tanjore: "Thanjavur",
  trivandrum: "Thiruvananthapuram",
  cochin: "Kochi",
  ernakulam: "Kochi",
  calicut: "Kozhikode",
  trichur: "Thrissur",
  quilon: "Kollam",
  palghat: "Palakkad",
  alleppey: "Alappuzha",
  bombay: "Mumbai",
  poona: "Pune",
  nasik: "Nashik",
  baroda: "Vadodara",
  allahabad: "Prayagraj",
  banaras: "Varanasi",
  benares: "Varanasi",
  kashi: "Varanasi",
  calcutta: "Kolkata",
  gurgaon: "Gurugram",
  vizag: "Visakhapatnam",
  rajamahendravaram: "Rajahmundry",
  rajamahendri: "Rajahmundry",
  cuddapah: "Kadapa",
  bezawada: "Vijayawada",
  ananthapuram: "Anantapur",
  pondicherry: "Puducherry",
  bhatinda: "Bathinda",
  panjim: "Panaji",
};

export interface Town extends Place {
  lat: number;
  lon: number;
}

const all: Town[] = Object.entries(TOWNS).flatMap(([state, list]) =>
  list.split(", ").map((one) => {
    const [, name, lat, lon] = /^(.+) (-?[\d.]+) (-?[\d.]+)$/.exec(one)!;
    return { name: name!, district: "", state, lat: Number(lat), lon: Number(lon) };
  }),
);
const byName = new Map(all.map((town) => [sound(town.name), town]));
const other = new Map(Object.entries(ALSO).map(([name, now]) => [sound(name), byName.get(sound(now))!]));
export const towns = (): readonly Town[] => all;

/** Two towns of about the same size share these names, so where the caller lives decides. */
const SHARED = new Set(
  [
    "Berhampur",
    "Sagar",
    "Amaravati",
    "Amravati",
    "Udaipur",
    "Bilaspur",
    "Kota",
    "Vijayapura",
    "Srinagar",
    "Durg",
    "Rewa",
    "Puri",
    "Rampur",
  ].map(sound),
);

/** The well-known town of that name. Not when they named another state, or a district that is not the town itself. */
export function townNamed(name: string, state = "", words = "", home: string[] = []): Town | null {
  const plain = sound(name.replace(/\b(city|town|district)\b/gi, ""));
  const town = byName.get(plain) ?? other.get(plain);
  if (!town) return null;
  if (!state && SHARED.has(sound(town.name)) && !home.includes(town.state)) return null;
  const same = (one: string) => sound(one) === sound(town.state);
  if (state && !same(state) && !(town.state === "Telangana" && /andhra/i.test(state))) return null;
  // "Guntur in Annamayya district" is a village.
  const district = /\b([A-Z][A-Za-z]+(?: [A-Z][a-z]+)?) (?:district|jilla|zilla|mandal|taluka?)\b/.exec(words)?.[1];
  return district && sound(district) !== sound(town.name) && !other.has(sound(district)) ? null : town;
}
