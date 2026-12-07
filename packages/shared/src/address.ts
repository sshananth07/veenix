// Malaysian postal address: up to three street lines, then "postcode city",
// then the state. Postcodes are always five digits.

export const MY_STATES = [
  "Johor",
  "Kedah",
  "Kelantan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Perak",
  "Perlis",
  "Pulau Pinang",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
  "W.P. Kuala Lumpur",
  "W.P. Labuan",
  "W.P. Putrajaya",
] as const;

export type AddressParts = {
  addressLine1?: string | null;
  addressLine2?: string | null;
  addressLine3?: string | null;
  postcode?: string | null;
  city?: string | null;
  state?: string | null;
};

const clean = (v: string | null | undefined) => (v ?? "").trim();

// The printed lines, e.g.
//   No. 12, Jalan SS 2/24
//   Taman Bahagia
//   47300 Petaling Jaya
//   Selangor
export function addressLines(a: AddressParts) {
  const lines = [a.addressLine1, a.addressLine2, a.addressLine3].map(clean).filter(Boolean);
  const cityLine = [clean(a.postcode), clean(a.city)].filter(Boolean).join(" ");
  if (cityLine) lines.push(cityLine);
  if (clean(a.state)) lines.push(clean(a.state));
  return lines;
}

export function composeAddress(a: AddressParts) {
  return addressLines(a).join(", ");
}

export function hasStructuredAddress(a: AddressParts) {
  return !!(clean(a.addressLine1) && clean(a.postcode) && clean(a.city) && clean(a.state));
}

export const isPostcode = (v: string) => /^\d{5}$/.test(v);
// ponytail: first-two-digit ranges; a few border towns differ (e.g. some 68xxx are Kuala Lumpur). It only suggests a state the person can change.
const POSTCODE_STATES: [number, number, (typeof MY_STATES)[number]][] = [
  [1, 2, "Perlis"], [5, 9, "Kedah"], [10, 14, "Pulau Pinang"], [15, 18, "Kelantan"], [20, 24, "Terengganu"],
  [25, 28, "Pahang"], [30, 36, "Perak"], [39, 39, "Pahang"], [40, 48, "Selangor"], [49, 49, "Pahang"],
  [50, 60, "W.P. Kuala Lumpur"], [62, 62, "W.P. Putrajaya"], [63, 68, "Selangor"], [69, 69, "Pahang"],
  [70, 73, "Negeri Sembilan"], [75, 78, "Melaka"], [79, 86, "Johor"], [87, 87, "W.P. Labuan"], [88, 91, "Sabah"], [93, 98, "Sarawak"],
];

/** The state a Malaysian postcode usually belongs to, or null when it isn't a full postcode or the range is unknown. */
export function stateFromPostcode(postcode: string): (typeof MY_STATES)[number] | null {
  if (!/^\d{5}$/.test(postcode.trim())) return null;
  const prefix = Number(postcode.trim().slice(0, 2));
  return POSTCODE_STATES.find(([lo, hi]) => prefix >= lo && prefix <= hi)?.[2] ?? null;
}
