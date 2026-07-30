// Geography resolution for imported records.
//
// The defect this fixes: NormalizedDirectoryRow parses city, state and country
// as separate fields, but DirectoryRecord flattened them into one free-text
// `geography` string. By promotion time the structure was gone, so the code
// hardcoded `isExport = false` and stamped **India** on every promoted account —
// a Nairobi distributor became an Indian account with "Nairobi, Kenya" in its
// state column. Export leads then failed geography scoring and priority-market
// filters silently.
//
// Resolution is deliberately conservative: an unrecognised place resolves to
// `country: null` rather than guessing India.

/** All Indian states and union territories, plus the spellings that actually
 *  appear in directory exports. */
const INDIAN_STATES: Record<string, string> = {};
function state(canonical: string, ...aliases: string[]) {
  INDIAN_STATES[canonical.toLowerCase()] = canonical;
  for (const a of aliases) INDIAN_STATES[a.toLowerCase()] = canonical;
}

state("West Bengal", "wb", "bengal");
state("Odisha", "orissa");
state("Assam");
state("Arunachal Pradesh");
state("Meghalaya");
state("Manipur");
state("Mizoram");
state("Nagaland");
state("Tripura");
state("Sikkim");
state("Bihar");
state("Jharkhand");
state("Chhattisgarh", "chattisgarh");
state("Madhya Pradesh", "mp");
state("Andhra Pradesh", "ap");
state("Telangana", "telengana");
state("Uttar Pradesh", "up");
state("Uttarakhand", "uttaranchal");
state("Maharashtra");
state("Gujarat");
state("Rajasthan");
state("Punjab");
state("Haryana");
state("Himachal Pradesh");
state("Karnataka");
state("Kerala");
state("Tamil Nadu", "tamilnadu");
state("Goa");
state("Delhi", "new delhi", "nct of delhi");
state("Jammu and Kashmir", "j&k", "jammu & kashmir");
state("Ladakh");
state("Puducherry", "pondicherry");
state("Chandigarh");
state("Andaman and Nicobar Islands", "andaman & nicobar");
state("Dadra and Nagar Haveli and Daman and Diu", "daman and diu", "dadra and nagar haveli");
state("Lakshadweep");

/** Major Indian cities, so "Kolkata" resolves to India rather than nowhere. */
const INDIAN_CITIES: Record<string, string> = {
  kolkata: "West Bengal", calcutta: "West Bengal", howrah: "West Bengal", siliguri: "West Bengal", durgapur: "West Bengal", asansol: "West Bengal",
  bhubaneswar: "Odisha", cuttack: "Odisha", rourkela: "Odisha",
  guwahati: "Assam", dibrugarh: "Assam", silchar: "Assam",
  patna: "Bihar", muzaffarpur: "Bihar",
  ranchi: "Jharkhand", jamshedpur: "Jharkhand", dhanbad: "Jharkhand",
  raipur: "Chhattisgarh", bhilai: "Chhattisgarh",
  bhopal: "Madhya Pradesh", indore: "Madhya Pradesh", jabalpur: "Madhya Pradesh",
  hyderabad: "Telangana", secunderabad: "Telangana",
  visakhapatnam: "Andhra Pradesh", vijayawada: "Andhra Pradesh", guntur: "Andhra Pradesh",
  lucknow: "Uttar Pradesh", kanpur: "Uttar Pradesh", varanasi: "Uttar Pradesh", noida: "Uttar Pradesh", ghaziabad: "Uttar Pradesh",
  mumbai: "Maharashtra", bombay: "Maharashtra", pune: "Maharashtra", nagpur: "Maharashtra", nashik: "Maharashtra", thane: "Maharashtra",
  ahmedabad: "Gujarat", surat: "Gujarat", vadodara: "Gujarat", rajkot: "Gujarat",
  jaipur: "Rajasthan", jodhpur: "Rajasthan", udaipur: "Rajasthan",
  bengaluru: "Karnataka", bangalore: "Karnataka", mysuru: "Karnataka", mangalore: "Karnataka",
  chennai: "Tamil Nadu", madras: "Tamil Nadu", coimbatore: "Tamil Nadu", madurai: "Tamil Nadu",
  kochi: "Kerala", cochin: "Kerala", thiruvananthapuram: "Kerala", calicut: "Kerala",
  gurugram: "Haryana", gurgaon: "Haryana", faridabad: "Haryana",
  ludhiana: "Punjab", amritsar: "Punjab",
};

/** Countries relevant to Ori-Plast's markets, with the aliases that appear in
 *  exports. Not a world gazetteer — an unrecognised country resolves to null,
 *  which is the safe answer. */
const COUNTRIES: Record<string, string> = {};
function country(canonical: string, ...aliases: string[]) {
  COUNTRIES[canonical.toLowerCase()] = canonical;
  for (const a of aliases) COUNTRIES[a.toLowerCase()] = canonical;
}

country("India", "bharat", "in", "ind");
country("Bangladesh", "bd");
country("Nepal", "np");
country("Bhutan", "bt");
country("Sri Lanka", "srilanka", "ceylon", "lk");
country("Maldives", "mv");
country("UAE", "united arab emirates", "u.a.e.", "u.a.e", "dubai", "abu dhabi", "sharjah", "ae", "emirates");
country("Saudi Arabia", "ksa", "saudi", "sa");
country("Oman", "sultanate of oman", "om", "muscat");
country("Qatar", "qa", "doha");
country("Bahrain", "bh", "manama");
country("Kuwait", "kw");
country("Kenya", "ke", "nairobi", "mombasa");
country("Tanzania", "tz", "dar es salaam");
country("Uganda", "ug", "kampala");
country("Ghana", "gh", "accra");
country("Nigeria", "ng", "lagos", "abuja");
country("Ethiopia", "et", "addis ababa");
country("Rwanda", "rw", "kigali");
country("Mozambique", "mz", "maputo");
country("Mauritius", "mu");
country("Singapore", "sg");
country("Malaysia", "my", "kuala lumpur");
country("Indonesia", "id", "jakarta");
country("Vietnam", "vn");
country("Philippines", "ph");
country("Thailand", "th");
country("United Kingdom", "uk", "england", "britain", "gb");
country("United States", "usa", "u.s.a.", "us", "america");
country("Australia", "au");
country("China", "cn");

export interface ResolvedGeography {
  country: string | null;
  state: string | null;
  city: string | null;
  /** True when the record belongs outside India and must be treated as export. */
  isExport: boolean;
  /** How the answer was reached, for the audit trail. */
  basis: "EXPLICIT_COUNTRY" | "INDIAN_STATE" | "INDIAN_CITY" | "COUNTRY_TOKEN" | "UNRESOLVED";
}

const UNRESOLVED: ResolvedGeography = { country: null, state: null, city: null, isExport: false, basis: "UNRESOLVED" };

function lookupCountry(token: string): string | null {
  return COUNTRIES[token.trim().toLowerCase()] ?? null;
}

function lookupState(token: string): string | null {
  return INDIAN_STATES[token.trim().toLowerCase()] ?? null;
}

/**
 * Resolve a record's geography from whatever fields the source provided.
 *
 * Explicit fields win. Free text is split on commas and each token tested
 * against countries, then Indian states, then Indian cities. An Indian state or
 * city implies India; nothing else does.
 */
export function resolveGeography(input: {
  country?: string | null;
  state?: string | null;
  city?: string | null;
  /** Free text such as "Nairobi, Kenya" or "Howrah, West Bengal, India". */
  geography?: string | null;
}): ResolvedGeography {
  // 1. An explicit country field is the most reliable signal there is.
  const explicit = input.country ? lookupCountry(input.country) : null;
  if (explicit) {
    const st = input.state ? lookupState(input.state) : null;
    return {
      country: explicit,
      state: explicit === "India" ? (st ?? input.state?.trim() ?? null) : null,
      city: input.city?.trim() || null,
      isExport: explicit !== "India",
      basis: "EXPLICIT_COUNTRY",
    };
  }

  // An unrecognised but non-empty country string is still a country — trust the
  // field's semantics over our gazetteer, and treat it as export unless it says
  // India. Guessing "India" here is what produced the original bug.
  if (input.country?.trim()) {
    const raw = input.country.trim();
    return {
      country: raw,
      state: null,
      city: input.city?.trim() || null,
      isExport: raw.toLowerCase() !== "india",
      basis: "EXPLICIT_COUNTRY",
    };
  }

  // 2. An explicit Indian state implies India.
  const explicitState = input.state ? lookupState(input.state) : null;
  if (explicitState) {
    return { country: "India", state: explicitState, city: input.city?.trim() || null, isExport: false, basis: "INDIAN_STATE" };
  }

  // 3. Fall back to free text, most-specific signal first.
  const tokens = [input.geography, input.state, input.city]
    .filter((t): t is string => Boolean(t && t.trim()))
    .flatMap((t) => t.split(/[,;/|]/))
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const c = lookupCountry(token);
    if (c && c !== "India") {
      return { country: c, state: null, city: input.city?.trim() || tokens[0] || null, isExport: true, basis: "COUNTRY_TOKEN" };
    }
  }
  for (const token of tokens) {
    const st = lookupState(token);
    if (st) return { country: "India", state: st, city: input.city?.trim() || null, isExport: false, basis: "INDIAN_STATE" };
  }
  for (const token of tokens) {
    const st = INDIAN_CITIES[token.toLowerCase()];
    if (st) return { country: "India", state: st, city: token, isExport: false, basis: "INDIAN_CITY" };
  }
  // "India" appearing alone, with no state.
  for (const token of tokens) {
    if (lookupCountry(token) === "India") {
      return { country: "India", state: null, city: input.city?.trim() || null, isExport: false, basis: "EXPLICIT_COUNTRY" };
    }
  }

  return { ...UNRESOLVED, city: input.city?.trim() || null };
}

export function isKnownCountry(value: string | null | undefined): boolean {
  return Boolean(value && lookupCountry(value));
}

export function canonicalCountry(value: string | null | undefined): string | null {
  return value ? lookupCountry(value) : null;
}

export function canonicalIndianState(value: string | null | undefined): string | null {
  return value ? lookupState(value) : null;
}

/**
 * Find an Indian state named anywhere in free text.
 *
 * `canonicalIndianState` matches a whole field; this scans prose, which is what
 * a search-result snippet is. Only unambiguous names are scanned: the short
 * aliases ("wb", "mp", "ap", "up") are excluded because they collide with
 * ordinary words and unit abbreviations, and a wrong state is worse than none —
 * it turns "no geography evidence" into a false conflict when two records are
 * compared.
 */
/**
 * Find an Indian city named anywhere in free text, and return it with its state.
 *
 * Dealer addresses routinely name only a locality — "3/192, BAZAR STREET,
 * SRIKALAHASTI" carries no state and no pincode. Reading the city is the only
 * way most of those records become targetable by geography at all: on a real
 * harvest of 562 dealer addresses, the state was stated in 32.
 *
 * Short names are excluded for the same reason as the state scan: a three-letter
 * token collides with ordinary words, and a wrong city means a wrong state.
 */
export function findIndianCityInText(text: string | null | undefined): { city: string; state: string } | null {
  const haystack = (text ?? "").toLowerCase();
  if (!haystack) return null;
  let best: { city: string; state: string; length: number } | null = null;
  for (const [city, state] of Object.entries(INDIAN_CITIES)) {
    if (city.length < 5) continue;
    if (!new RegExp(`\\b${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(haystack)) continue;
    if (!best || city.length > best.length) best = { city, state, length: city.length };
  }
  return best ? { city: best.city, state: best.state } : null;
}

export function findIndianStateInText(text: string | null | undefined): string | null {
  const haystack = (text ?? "").toLowerCase();
  if (!haystack) return null;
  let best: { name: string; length: number } | null = null;
  for (const [alias, canonical] of Object.entries(INDIAN_STATES)) {
    if (alias.length < 4) continue;
    if (!new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(haystack)) continue;
    // Longest alias wins: "Andhra Pradesh" must not lose to a bare "Pradesh"
    // substring of another state's name.
    if (!best || alias.length > best.length) best = { name: canonical, length: alias.length };
  }
  return best?.name ?? null;
}
