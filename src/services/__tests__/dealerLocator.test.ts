// Harvesting a competitor's public dealer locator into the account universe.
//
// Why this exists: two live probes showed general web search returns
// manufacturers, not dealers — they rank for "PVC pipe dealer <state>" while
// the dealers themselves rarely rank at all. But one of the pages search kept
// returning IS the list. A single fetch of finolexpipes.com/dealers yields 562
// named dealers with addresses and phone numbers, every one a business that
// sells pipes for a living and already carries a rival.
//
// The compliance gate is the load-bearing part, so most of these tests are
// about refusing rather than extracting.

import { describe, expect, it } from "vitest";
import { evaluateRobots, parseRobots } from "../robots";
import { extractDealers } from "../dealerLocator";

// The shape a real locator uses, taken from the live page: a name, its address
// beneath, a labelled phone, then a manufacturer-domain email alias.
const PAGE = `
<html><body>
<select><option>Select City</option><option>WEST BENGAL</option></select>
<div>K. P. RANGAIAH CHETTY SONS</div>
<div>3/192, BAZAR STREET, SRIKALAHASTI</div>
<span>Mob / Tel :</span><span>9848125633</span>
<span>Email:</span><span>kprangaiahchettysons@finolexpipes.com</span>
<div>JAGDAMBA SALES CORPORATION</div>
<div>PLOT NO.4, NEAR PEDDAMMA TEMPLE, HYDERABAD 500081</div>
<span>Mob / Tel :</span><span>+91 9347358901</span>
<div>BALAJI PIPES AND FITTINGS</div>
<div>12 GT ROAD, HOWRAH</div>
<span>Mob / Tel :</span><span>9830012345</span>
</body></html>`;

describe("extracting dealers from a locator page", () => {
  const dealers = extractDealers(PAGE);

  it("finds every dealer record", () => {
    expect(dealers).toHaveLength(3);
    expect(dealers.map((d) => d.company)).toContain("K. P. RANGAIAH CHETTY SONS");
  });

  it("keeps the dealer's own phone, normalised", () => {
    const jagdamba = dealers.find((d) => d.company.startsWith("JAGDAMBA"))!;
    expect(jagdamba.phone).toBe("9347358901"); // +91 stripped
  });

  it("does NOT collect the email addresses", () => {
    // The listings carry @finolexpipes.com aliases. Those route to the
    // competitor, not the dealer, so storing them as dealer contacts would be
    // simply wrong — and would put a rival's address in an outreach queue.
    const serialised = JSON.stringify(dealers);
    expect(serialised).not.toContain("@finolexpipes.com");
    expect(serialised).not.toContain("kprangaiahchettysons");
  });

  it("resolves geography from the address, not the page heading", () => {
    // The live page lists Andhra and Maharashtra addresses under a "WEST
    // BENGAL" dropdown heading. Reading the heading would mislabel most of it.
    const howrah = dealers.find((d) => d.company.startsWith("BALAJI"))!;
    expect(howrah.state).toBe("West Bengal");
    const hyderabad = dealers.find((d) => d.company.startsWith("JAGDAMBA"))!;
    expect(hyderabad.state).toBe("Telangana");
    expect(hyderabad.pincode).toBe("500081");
  });

  it("leaves geography null rather than guessing", () => {
    // Srikalahasti is a real town the city gazetteer does not cover. Null is
    // the honest answer; inventing a state would put the dealer in the wrong
    // salesperson's list.
    const srikalahasti = dealers.find((d) => d.company.startsWith("K. P."))!;
    expect(srikalahasti.state).toBeNull();
  });

  it("skips page furniture that sits where a name would", () => {
    expect(dealers.map((d) => d.company)).not.toContain("Select City");
    expect(dealers.every((d) => !/^select/i.test(d.company))).toBe(true);
  });

  it("returns nothing for a page with no dealer records", () => {
    expect(extractDealers("<html><body><p>No dealers here.</p></body></html>")).toEqual([]);
  });
});

describe("robots.txt is the gate", () => {
  it("honours an explicit disallow on the path", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /dealers");
    expect(evaluateRobots(rules, "/dealers/").verdict).toBe("DISALLOWED");
  });

  it("treats an empty Disallow as permission, not a block", () => {
    // "Disallow:" with no value means nothing is disallowed. Reading it as a
    // path prefix would block the entire site.
    const rules = parseRobots("User-agent: *\nDisallow:");
    expect(evaluateRobots(rules, "/dealers/").verdict).toBe("ALLOWED");
  });

  it("lets a longer Allow carve an exception out of a broad Disallow", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /\nAllow: /dealers/");
    expect(evaluateRobots(rules, "/dealers/").verdict).toBe("ALLOWED");
  });

  it("prefers a group naming our agent over the wildcard group", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: OriPlastLeadRadar\nAllow: /dealers/");
    expect(evaluateRobots(rules, "/dealers/", "OriPlastLeadRadar").verdict).toBe("ALLOWED");
    expect(evaluateRobots(rules, "/dealers/", "SomeOtherBot").verdict).toBe("DISALLOWED");
  });

  it("shares one rule set across consecutive user-agent lines", () => {
    const rules = parseRobots("User-agent: a\nUser-agent: b\nDisallow: /x");
    expect(rules).toHaveLength(1);
    expect(rules[0].agents).toEqual(["a", "b"]);
  });

  it("applies wildcard and end-anchor patterns", () => {
    expect(evaluateRobots(parseRobots("User-agent: *\nDisallow: /*.pdf$"), "/a/b.pdf").verdict).toBe("DISALLOWED");
    expect(evaluateRobots(parseRobots("User-agent: *\nDisallow: /*.pdf$"), "/a/b.pdf?x=1").verdict).toBe("ALLOWED");
  });

  it("allows when no rule matches", () => {
    expect(evaluateRobots(parseRobots("User-agent: *\nDisallow: /admin"), "/dealers/").verdict).toBe("ALLOWED");
  });
});
