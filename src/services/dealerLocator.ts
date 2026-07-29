// Harvest a competitor's public dealer locator into the account universe.
//
// Two live probes established the reason for this. Searching "PVC pipe dealer
// Odisha" returns manufacturers, not dealers — they invest in ranking for
// exactly those terms while the dealers themselves rarely rank at all. Blocking
// the manufacturers cleaned up the results and did not produce any dealers; a
// second probe returned three more manufacturers that were not on the blocklist.
// General web search is the wrong channel for this.
//
// But one of the pages it kept returning is the answer. A manufacturer's dealer
// locator IS the list: every business on it sells pipes for a living and already
// carries a rival, which is precisely Ori-Plast's conversion target. One fetch
// of finolexpipes.com/dealers yields 563 named dealers with addresses and phone
// numbers.
//
// What this is NOT: a crawler. It fetches ONE page that a human has registered,
// after asking the host's robots.txt, and hands the result to the existing
// collector ingestion — which dedupes against the account universe, records
// governance, and promotes to a Universe Record that spends no enrichment
// credit. Every guard that already applied to Scrapy and ParseHub output
// applies here unchanged.

import { findIndianCityInText, findIndianStateInText } from "@/lib/geography";
import { isCompetitorDomain, registrableDomain } from "@/lib/constants";
import { checkRobots, type RobotsVerdict } from "./robots";
import type { RawCollectorItem } from "./webCollectors";

const FETCH_TIMEOUT_MS = 45_000;
const MAX_BYTES = 8 * 1024 * 1024;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** Indian mobile/landline shapes, normalised to bare digits before matching. */
const PHONE = /^(?:\+?91)?[6-9]\d{9}$/;

/** Lines that are page furniture rather than a dealer name. */
const FURNITURE =
  /^(select|choose|search|find|home|about|contact|products?|dealers?|distributors?|state|city|district|address|mob|tel|phone|email|filter|reset|submit|view|more|back|next|previous|all)\b/i;

export interface HarvestedDealer {
  company: string;
  address: string;
  phone: string | null;
  state: string | null;
  city: string | null;
  pincode: string | null;
}

/**
 * Pull dealer records out of locator page text.
 *
 * Deterministic, not LLM: the page is 600 KB and holds a thousand records, so
 * asking a model to read it would cost more than the list is worth and would
 * introduce the one thing this pipeline refuses to accept — invented facts in
 * an evidence path. The shape it keys on is the universal one for a dealer
 * listing: a name, an address beneath it, and a phone number beside them.
 *
 * Exported for testing against real fixtures, because the parsing is the part
 * most likely to rot when a competitor redesigns their site.
 */
export function extractDealers(html: string): HarvestedDealer[] {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: HarvestedDealer[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const digits = lines[i].replace(/[\s()-]/g, "");
    if (!PHONE.test(digits)) continue;

    // Walk back over the "Mob / Tel :" style label to the address, then the name.
    let j = i - 1;
    while (j >= 0 && /^(mob|tel|phone|contact|call)\b/i.test(lines[j])) j--;
    const address = lines[j] ?? "";
    const company = lines[j - 1] ?? "";

    if (!company || company.length < 4 || FURNITURE.test(company)) continue;
    if (!address || address.length < 8) continue;
    // A "name" that is itself a phone number or a bare number is a mis-parse.
    if (/^\+?\d[\d\s()-]*$/.test(company)) continue;

    const phone = digits.replace(/^(\+?91)/, "");
    const key = `${company.toLowerCase()}|${phone}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // From the address itself. State headings on these pages are dropdown
    // options rather than record labels — the Finolex page lists a Thane and an
    // Andhra address under a "WEST BENGAL" heading — so reading the heading
    // would mislabel most of the list.
    //
    // Most addresses name only a locality, so the city is the fallback and does
    // most of the work: on the Finolex list the state is stated in 32 of 562.
    // Without it, geography targeting is unusable for the rest.
    const namedState = findIndianStateInText(address);
    const namedCity = findIndianCityInText(address);

    out.push({
      company: company.slice(0, 160),
      address: address.slice(0, 300),
      phone,
      state: namedState ?? namedCity?.state ?? null,
      city: namedCity?.city ?? null,
      pincode: address.match(/\b[1-9]\d{5}\b/)?.[0] ?? null,
    });
  }
  return out;
}

export type HarvestResult =
  | {
      ok: true;
      dealers: HarvestedDealer[];
      items: RawCollectorItem[];
      robots: RobotsVerdict;
      fetchedBytes: number;
      /**
       * How many records carry a resolvable state. Reported because it is
       * usually a minority — dealer addresses name a locality and nothing else,
       * and the city gazetteer covers major towns rather than the long tail.
       * A caller that assumed the list was geo-targetable would be wrong about
       * most of it, so the number is stated rather than left to be discovered.
       */
      geographyResolved: number;
    }
  | { ok: false; error: string; robots?: RobotsVerdict };

export interface HarvestOptions {
  /** Set when a human has read the host's terms and accepted them. Required
   *  when robots.txt could not be obtained. */
  termsReviewed?: boolean;
  /** Recorded on every produced item. */
  retrievedAt?: string;
}

/**
 * Fetch one dealer locator page and return account-universe candidates.
 *
 * Refuses on a robots disallow, always. Refuses on an unobtainable robots.txt
 * unless a human has reviewed the host's terms — "the host would not tell us"
 * is a different fact from "the host said yes", and finolexpipes.com is exactly
 * that case: it serves its pages and 403s its robots.txt.
 */
export async function harvestDealerLocator(url: string, opts: HarvestOptions = {}): Promise<HarvestResult> {
  const robots = await checkRobots(url);

  if (robots.verdict === "DISALLOWED") {
    return { ok: false, error: `robots.txt disallows this page: ${robots.reason}`, robots: robots.verdict };
  }
  if (robots.verdict === "UNKNOWN" && !opts.termsReviewed) {
    return {
      ok: false,
      error: `${robots.reason} Register this source with termsReviewed once a person has read the host's terms; it will not be fetched until then.`,
      robots: robots.verdict,
    };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "follow",
    });
  } catch (e) {
    return { ok: false, error: `Could not reach the page: ${e instanceof Error ? e.message : String(e)}`, robots: robots.verdict };
  }
  if (!response.ok) {
    return { ok: false, error: `Page fetch failed: HTTP ${response.status}`, robots: robots.verdict };
  }

  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    return { ok: false, error: `Page is ${(declared / 1024 / 1024).toFixed(1)} MB, above the ${MAX_BYTES / 1024 / 1024} MB limit.`, robots: robots.verdict };
  }

  const html = await response.text();
  const dealers = extractDealers(html);
  if (dealers.length === 0) {
    return {
      ok: false,
      error: "No dealer records found. The page is probably rendered by JavaScript or has changed layout — re-check the URL before assuming the source is empty.",
      robots: robots.verdict,
    };
  }

  const retrievedAt = opts.retrievedAt ?? new Date().toISOString().slice(0, 10);
  const host = registrableDomain(url) ?? url;
  const fromCompetitor = isCompetitorDomain(url);

  return {
    ok: true,
    robots: robots.verdict,
    fetchedBytes: html.length,
    geographyResolved: dealers.filter((d) => d.state).length,
    dealers,
    items: dealers.map((d) => ({
      company: d.company,
      title: d.company,
      snippet: [d.address, d.city, d.state, d.pincode].filter(Boolean).join(", "),
      sourceUrl: url,
      geography: d.state ?? undefined,
      retrievedAt,
      raw: {
        address: d.address,
        // The dealer's own number. Emails on these pages are NOT collected:
        // Finolex's listings carry @finolexpipes.com aliases, which route to
        // the competitor rather than the dealer, so storing them as dealer
        // contacts would be simply wrong.
        phone: d.phone,
        city: d.city,
        pincode: d.pincode,
        harvestedFrom: host,
        // Why this account is interesting, kept with the record: a dealer on a
        // rival's locator already sells pipes and already carries that rival.
        carriesCompetitorBrand: fromCompetitor ? host : null,
      },
    })),
  };
}
