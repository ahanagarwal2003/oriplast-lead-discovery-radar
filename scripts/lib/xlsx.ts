// Minimal, dependency-free .xlsx reader for the benchmark loader.
//
// Why not exceljs (already a dependency, used by src/services/export.ts to
// WRITE workbooks)? The supplied lead workbooks are emitted by a writer that
// namespace-prefixes every OOXML tag (`<x:workbook>`, `<x:sheets>`, `<x:row>`).
// exceljs's SAX handlers match unprefixed tag names only, so it parses the file
// without error and hands back a workbook with zero sheets — it fails on
// `model.workbook.sheets` being undefined. Rather than pin a fork, this reader
// strips namespace prefixes and handles both shapes.
//
// Scope is deliberately narrow: enough to read a rectangular sheet of strings
// and numbers. No styles, formulas-as-formulas, merged cells or charts.

import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

// ------------------------------------------------------------------- zip

interface ZipEntry {
  name: string;
  data: Buffer;
}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;

// Locate the End Of Central Directory record. It sits at the end of the file,
// after an optional comment of up to 64 KiB, so scan backwards for its signature.
function findEocd(buf: Buffer): number {
  const min = Math.max(0, buf.length - 0x10000 - 22);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  throw new Error("Not a zip file: no end-of-central-directory record found.");
}

function readZip(path: string): Map<string, Buffer> {
  const buf = readFileSync(path);
  const eocd = findEocd(buf);
  const entryCount = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16); // central directory offset

  const entries = new Map<string, Buffer>();
  for (let i = 0; i < entryCount; i++) {
    if (buf.readUInt32LE(p) !== CEN_SIG) {
      throw new Error(`Corrupt zip: bad central-directory signature at entry ${i}.`);
    }
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);

    // The local header repeats the name and carries its own extra field, whose
    // length routinely differs from the central directory's. Re-read it.
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compressedSize);

    const entry: ZipEntry = {
      name,
      data: method === 0 ? Buffer.from(raw) : inflateRawSync(raw),
    };
    entries.set(entry.name, entry.data);

    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// ------------------------------------------------------------------- xml

// Drop namespace prefixes so `<x:row>` and `<row>` parse identically.
function stripNamespaces(xml: string): string {
  return xml.replace(/<(\/?)[A-Za-z0-9_.-]+:/g, "<$1");
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function unescapeXml(s: string): string {
  return s.replace(/&(#x?[0-9A-Fa-f]+|[a-z]+);/g, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      return String.fromCodePoint(parseInt(code.slice(2), 16));
    }
    if (code.startsWith("#")) return String.fromCodePoint(parseInt(code.slice(1), 10));
    return ENTITIES[code] ?? whole;
  });
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1] : null;
}

// "BC" -> 54 (0-indexed column number)
export function columnIndex(ref: string): number {
  const letters = ref.match(/^([A-Z]+)/)?.[1] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// --------------------------------------------------------------- workbook

export interface Sheet {
  name: string;
  /** Rows keyed by their true 1-indexed spreadsheet row number. Sparse: a row
   *  absent from the file is absent here, so row numbers stay trustworthy for
   *  provenance (`sourceRef.row`). */
  rows: Map<number, string[]>;
}

export interface Workbook {
  sheets: Sheet[];
  sheet(name: string): Sheet | undefined;
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const doc = stripNamespaces(xml);
  const out: string[] = [];
  // Each <si> may hold one <t> or several inside rich-text <r> runs; concatenate.
  for (const si of doc.match(/<si\b[^>]*>[\s\S]*?<\/si>|<si\b[^>]*\/>/g) ?? []) {
    const parts = [...si.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1]));
    out.push(parts.join(""));
  }
  return out;
}

function parseSheet(xml: string, shared: string[]): Map<number, string[]> {
  const doc = stripNamespaces(xml);
  const rows = new Map<number, string[]>();

  for (const rowMatch of doc.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNum = Number(attr(rowMatch[1], "r") ?? 0);
    if (!rowNum) continue;

    const cells = new Map<number, string>();
    // Self-closing (<c r="A1"/>) and paired (<c r="A1">…</c>) cells both occur.
    for (const c of rowMatch[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = c[1];
      const body = c[2] ?? "";
      const ref = attr(tag, "r");
      if (!ref) continue;
      const type = attr(tag, "t");

      let value = "";
      if (type === "inlineStr") {
        value = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join("");
      } else {
        const v = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawValue = v ? unescapeXml(v[1]) : "";
        if (type === "s") {
          value = shared[Number(rawValue)] ?? "";
        } else if (type === "b") {
          value = rawValue === "1" ? "TRUE" : "FALSE";
        } else {
          value = rawValue;
        }
      }
      cells.set(columnIndex(ref), value.trim());
    }

    if (cells.size === 0) continue;
    const width = Math.max(...cells.keys()) + 1;
    rows.set(
      rowNum,
      Array.from({ length: width }, (_, i) => cells.get(i) ?? "")
    );
  }
  return rows;
}

export function readWorkbook(path: string): Workbook {
  const files = readZip(path);
  const text = (name: string): string | undefined => files.get(name)?.toString("utf8");

  const workbookXml = text("xl/workbook.xml");
  if (!workbookXml) throw new Error(`${path}: missing xl/workbook.xml — not an xlsx file.`);
  const relsXml = text("xl/_rels/workbook.xml.rels") ?? "";
  const shared = parseSharedStrings(text("xl/sharedStrings.xml"));

  // rId -> target path, so sheet order/name maps to the right sheetN.xml.
  const relTargets = new Map<string, string>();
  for (const rel of stripNamespaces(relsXml).matchAll(/<Relationship\b([^>]*)\/>/g)) {
    const id = attr(rel[1], "Id");
    const target = attr(rel[1], "Target");
    if (id && target) relTargets.set(id, target.replace(/^\/?(xl\/)?/, ""));
  }

  const sheets: Sheet[] = [];
  for (const s of stripNamespaces(workbookXml).matchAll(/<sheet\b([^>]*)\/>/g)) {
    const name = unescapeXml(attr(s[1], "name") ?? "");
    const rid = attr(s[1], "id"); // r:id, prefix already stripped
    const target = rid ? relTargets.get(rid) : undefined;
    const xml = target ? text(`xl/${target}`) : undefined;
    if (!xml) continue;
    sheets.push({ name, rows: parseSheet(xml, shared) });
  }

  if (sheets.length === 0) throw new Error(`${path}: no readable worksheets.`);
  return { sheets, sheet: (name) => sheets.find((x) => x.name === name) };
}

// ---------------------------------------------------------------- tables

export interface SheetTable {
  headers: string[];
  /** `row` is the true spreadsheet row number, preserved for provenance. */
  records: { row: number; values: Record<string, string> }[];
}

/**
 * Find the header row and read the records beneath it.
 *
 * Both supplied workbooks prefix the data with title/subtitle banner rows that
 * occupy a single cell, so the header is detected as the first row carrying at
 * least `minColumns` short, non-empty cells rather than assumed to be row 1.
 */
export function readTable(sheet: Sheet, opts?: { minColumns?: number; maxHeaderLength?: number }): SheetTable {
  const minColumns = opts?.minColumns ?? 5;
  const maxHeaderLength = opts?.maxHeaderLength ?? 60;
  const rowNumbers = [...sheet.rows.keys()].sort((a, b) => a - b);

  let headerRow = -1;
  for (const n of rowNumbers) {
    const cells = sheet.rows.get(n)!.filter((c) => c !== "");
    if (cells.length >= minColumns && cells.every((c) => c.length <= maxHeaderLength)) {
      headerRow = n;
      break;
    }
  }
  if (headerRow === -1) return { headers: [], records: [] };

  const headers = sheet.rows.get(headerRow)!;
  const records: SheetTable["records"] = [];
  for (const n of rowNumbers) {
    if (n <= headerRow) continue;
    const row = sheet.rows.get(n)!;
    if (row.every((c) => c === "")) continue;
    const values: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h) values[h] = row[i] ?? "";
    });
    records.push({ row: n, values });
  }
  return { headers: headers.filter(Boolean), records };
}
