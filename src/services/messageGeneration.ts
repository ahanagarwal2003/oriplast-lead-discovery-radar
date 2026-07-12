// Copy-ready message drafts. Nothing here sends anything — drafts are stored
// on the lead and surfaced with copy buttons only.

import type { MessageType } from "@/lib/constants";
import { recommendCatalogues } from "./productMatching";

export interface MessageContext {
  leadType: string;
  companyName: string;
  projectName?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  products: string[];
  contactName?: string | null;
  contactTitle?: string | null;
  buyerType?: string | null;
  score: number;
  priorityBand: string;
  sourceUrl?: string | null;
  whyNow?: string | null;
  procurementWindow?: string | null;
  projectStage?: string | null;
}

export interface GeneratedMessage {
  messageType: MessageType;
  subject?: string;
  body: string;
}

function place(ctx: MessageContext): string {
  return [ctx.city, ctx.state, ctx.country].filter(Boolean).join(", ") || "the region";
}

function productLine(ctx: MessageContext): string {
  return ctx.products.slice(0, 3).join(", ") || "PVC/CPVC piping systems";
}

function greeting(ctx: MessageContext): string {
  return ctx.contactName ? `Dear ${ctx.contactName},` : "Dear Sir/Madam,";
}

function askForRightPerson(ctx: MessageContext): string {
  return ctx.contactName
    ? ""
    : "\n\nIf you are not the right person for purchase decisions, could you kindly connect me with your procurement or purchase team?";
}

function whyNowLine(ctx: MessageContext): string {
  return ctx.whyNow ? `Why now: ${ctx.whyNow}\n` : "";
}

function windowLine(ctx: MessageContext): string {
  if (!ctx.procurementWindow || ctx.procurementWindow === "UNKNOWN") return "";
  const stage = ctx.projectStage && ctx.projectStage !== "UNKNOWN" ? ` | Stage: ${ctx.projectStage.replaceAll("_", " ").toLowerCase()}` : "";
  return `Procurement window: ${ctx.procurementWindow.replaceAll("_", " ").toLowerCase()}${stage}\n`;
}

export function generateMessage(type: MessageType, ctx: MessageContext): GeneratedMessage {
  const catalogues = recommendCatalogues(ctx.products);
  const catLine = catalogues.length ? `Suggested attachment${catalogues.length > 1 ? "s" : ""}: ${catalogues.join("; ")}.` : "";

  switch (type) {
    case "INTERNAL_SALES_NOTE":
      return {
        messageType: type,
        subject: `New ${ctx.priorityBand} lead: ${ctx.companyName}${ctx.projectName ? ` — ${ctx.projectName}` : ""}`,
        body: `Lead assignment note\n\nCompany: ${ctx.companyName}\n${ctx.projectName ? `Project: ${ctx.projectName}\n` : ""}Location: ${place(ctx)}\nType: ${ctx.leadType === "EXPORT" ? `Export — ${ctx.buyerType ?? "distributor/importer"}` : `Domestic project${ctx.buyerType ? ` — ${ctx.buyerType}` : ""}`}\nProduct fit: ${productLine(ctx)}\nScore: ${ctx.score}/100 (${ctx.priorityBand})\n${whyNowLine(ctx)}${windowLine(ctx)}${ctx.contactName ? `Contact: ${ctx.contactName}${ctx.contactTitle ? `, ${ctx.contactTitle}` : ""}\n` : "Contact: not yet identified — ask for procurement/purchase.\n"}${ctx.sourceUrl ? `Source: ${ctx.sourceUrl}\n` : ""}\nAction: make first contact this week and confirm requirement, quantity and timeline.\n${catLine}`,
      };

    case "EXPORT_INTRO_EMAIL":
      return {
        messageType: type,
        subject: `Ori-Plast (India) — ${productLine(ctx)} for ${ctx.companyName}`,
        body: `${greeting(ctx)}\n\nI am writing from Ori-Plast, an established Indian manufacturer of plastic piping systems — including ${productLine(ctx)} — supplying distributors and projects across the Middle East, South Asia and Africa.\n\nWe understand ${ctx.companyName} handles ${ctx.buyerType?.toLowerCase() ?? "building and plumbing materials"} in ${place(ctx)}. We would be glad to share our export price list and discuss a distribution arrangement.${askForRightPerson(ctx)}\n\nCould we schedule a short call this week?\n\nBest regards,\nExport Team, Ori-Plast\n\n${catLine}`,
      };

    case "DOMESTIC_OUTREACH_EMAIL":
      return {
        messageType: type,
        subject: `Ori-Plast piping systems for ${ctx.projectName ?? ctx.companyName}`,
        body: `${greeting(ctx)}\n\nWe noticed ${ctx.projectName ? `the ${ctx.projectName} project` : "your upcoming project"} in ${place(ctx)}. Ori-Plast manufactures ${productLine(ctx)} and supplies major projects across East and Central India with full technical support.\n\nWe would like to share our project pricing and relevant approvals for your plumbing and water-management packages.${askForRightPerson(ctx)}\n\nMay I arrange a brief discussion with your team?\n\nRegards,\nProjects Team, Ori-Plast\n\n${catLine}`,
      };

    case "WHATSAPP_RSM_NOTE":
      return {
        messageType: type,
        body: `New ${ctx.priorityBand} lead for you:\n${ctx.companyName}${ctx.projectName ? ` — ${ctx.projectName}` : ""}, ${place(ctx)}.\nFit: ${productLine(ctx)}. Score ${ctx.score}/100.\n${whyNowLine(ctx)}${ctx.contactName ? `Contact: ${ctx.contactName}${ctx.contactTitle ? ` (${ctx.contactTitle})` : ""}.` : "No named contact yet — please identify purchase/procurement."}\n${ctx.sourceUrl ? `Source: ${ctx.sourceUrl}` : ""}\nPlease make first contact and update status.`,
      };

    case "PROCUREMENT_REQUEST":
      return {
        messageType: type,
        subject: `Request: procurement contact for ${ctx.projectName ?? ctx.companyName}`,
        body: `${greeting(ctx)}\n\nWe are an Indian manufacturer of ${productLine(ctx)} and would like to submit our product range and pricing for ${ctx.projectName ? `the ${ctx.projectName} project` : "your upcoming requirements"} in ${place(ctx)}.\n\nCould you kindly share the contact of the person handling plumbing/piping procurement, or forward this note to them?\n\nThank you,\nOri-Plast`,
      };

    case "FOLLOW_UP":
      return {
        messageType: type,
        subject: `Following up — Ori-Plast for ${ctx.companyName}`,
        body: `${greeting(ctx)}\n\nFollowing up on my earlier note about ${productLine(ctx)} for ${ctx.projectName ?? "your requirements"} in ${place(ctx)}. Happy to share samples, certifications or pricing — whichever is most useful at this stage.\n\nWould next week suit for a short call?\n\nBest regards,\nOri-Plast`,
      };
  }
}
