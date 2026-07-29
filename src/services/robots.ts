// robots.txt evaluation.
//
// The collector model has carried a `robotsStatus` field since Phase 5, and
// `guardCollector` refuses to ingest anything from a DISALLOWED source — but the
// status was set by hand, so it recorded what someone believed rather than what
// the host actually said. Anything that fetches a page automatically has to ask
// the host first, and ask it the same way every time.
//
// Deliberately small: enough of RFC 9309 to answer "may this path be fetched",
// and no crawling machinery. It is a gate, not a spider.

const FETCH_TIMEOUT_MS = 15_000;
const USER_AGENT = "OriPlastLeadRadar";

export type RobotsVerdict = "ALLOWED" | "DISALLOWED" | "UNKNOWN";

export interface RobotsDecision {
  verdict: RobotsVerdict;
  /** What the host said, in reviewer-readable terms. */
  reason: string;
  /** The rule that decided it, when one did. */
  matchedRule?: string;
}

interface RobotsGroup {
  agents: string[];
  allow: string[];
  disallow: string[];
}

/** Parse robots.txt into agent groups. Comments and unknown directives ignored. */
export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    const [rawField, ...rest] = line.split(":");
    const field = rawField.trim().toLowerCase();
    const value = rest.join(":").trim();

    if (field === "user-agent") {
      // Consecutive user-agent lines share one group of rules.
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" && value) current.allow.push(value);
    // An empty Disallow means "nothing is disallowed" — it is a permission, not
    // a rule, and treating it as a path prefix would block everything.
    else if (field === "disallow" && value) current.disallow.push(value);
  }
  return groups;
}

/** Does a robots path pattern match this path? Supports * and $. */
function matches(pattern: string, path: string): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  const anchored = escaped.endsWith("\\$") ? `^${escaped.slice(0, -2)}$` : `^${escaped}`;
  try {
    return new RegExp(anchored).test(path);
  } catch {
    return false;
  }
}

/**
 * Evaluate parsed rules for one path.
 *
 * The group for our own agent wins over the wildcard group, and within a group
 * the longest matching rule wins — both as RFC 9309 specifies. Allow beats
 * Disallow at equal length, which is what lets a host carve an exception out of
 * a broad block.
 */
export function evaluateRobots(groups: RobotsGroup[], path: string, userAgent = USER_AGENT): RobotsDecision {
  const agent = userAgent.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  const wildcard = groups.filter((g) => g.agents.includes("*"));
  const applicable = specific.length ? specific : wildcard;

  if (!applicable.length) {
    return { verdict: "ALLOWED", reason: "robots.txt names no group that applies to this agent." };
  }

  let best: { rule: string; allow: boolean; length: number } | null = null;
  for (const group of applicable) {
    for (const rule of group.disallow) {
      if (matches(rule, path) && (!best || rule.length > best.length)) best = { rule, allow: false, length: rule.length };
    }
    for (const rule of group.allow) {
      if (matches(rule, path) && (!best || rule.length >= best.length)) best = { rule, allow: true, length: rule.length };
    }
  }

  if (!best) return { verdict: "ALLOWED", reason: "No rule in robots.txt matches this path." };
  return {
    verdict: best.allow ? "ALLOWED" : "DISALLOWED",
    reason: best.allow ? `Explicitly allowed by "${best.rule}".` : `Disallowed by "${best.rule}".`,
    matchedRule: best.rule,
  };
}

/**
 * Ask a host whether a path may be fetched.
 *
 * An unreachable or refused robots.txt returns UNKNOWN rather than ALLOWED.
 * RFC 9309 permits treating a 4xx as no-restrictions, and most crawlers do —
 * but "the host would not tell us" is a different fact from "the host said
 * yes", and the difference is worth a human decision. `guardCollector` refuses
 * UNKNOWN sources unless someone has reviewed the terms and said so.
 * finolexpipes.com is exactly this case: it serves its pages and 403s its
 * robots.txt.
 */
export async function checkRobots(url: string, userAgent = USER_AGENT): Promise<RobotsDecision> {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return { verdict: "UNKNOWN", reason: "Not a valid URL." };
  }

  const robotsUrl = `${target.origin}/robots.txt`;
  let response: Response;
  try {
    response = await fetch(robotsUrl, {
      headers: { "User-Agent": userAgent, Accept: "text/plain" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (e) {
    return { verdict: "UNKNOWN", reason: `Could not reach robots.txt: ${e instanceof Error ? e.message : String(e)}` };
  }

  if (response.status === 401 || response.status === 403) {
    return { verdict: "UNKNOWN", reason: `Host refused robots.txt (HTTP ${response.status}). It did not grant permission; it declined to state one.` };
  }
  if (response.status >= 500) {
    // A server error is explicitly "try later", never "help yourself".
    return { verdict: "DISALLOWED", reason: `robots.txt returned HTTP ${response.status}; treat as disallowed until the host responds.` };
  }
  if (response.status === 404) {
    return { verdict: "ALLOWED", reason: "No robots.txt published, so no restrictions are stated." };
  }

  const body = await response.text();
  if (!body.trim() || /<html/i.test(body.slice(0, 200))) {
    return { verdict: "UNKNOWN", reason: "robots.txt was empty or served as an HTML page rather than a policy." };
  }
  return evaluateRobots(parseRobots(body), target.pathname + target.search, userAgent);
}
