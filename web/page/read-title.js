// The title block (#56): name, number, revision and material of the part. Only what stands at a label of its own is filled
// in; what has no label, or two answers, is offered and never chosen. The usual fields: GTRI Machine Services, Drafting
// Standards (2011), section 2.3, page 2. Original code.

import { changesOf, DATE, statement } from "./read-general.js";
import { boxOf } from "./read-near.js";
import { middle } from "./read-texts.js";
import { scaleOf, strange, tidy } from "./read-words.js";

const NO = String.raw`(?:(?:NO|NR|NUMBER|NUMMER)\b\.?|#)`;
// [field, its label, may it be filled in]. NAME alone is also the head of a list of people, and the number of a part need
// not be that of the drawing.
const LABELS = [
  ["drawing_number", new RegExp(String.raw`^(?:(?:DRAWING|DWG|DRG)\.?[ -]?${NO}|ZEICHNUNGS?[- ]?${NO})`, "i"), true],
  ["drawing_number", new RegExp(String.raw`^(?:PART[ -]?${NO}|P\/N\b|TEILE?[- ]?${NO}|SACH[- ]?${NO})`, "i"), false],
  ["part_name", /^(?:(?:DRAWING |PART )?TITLE|PART NAME|BENENNUNG|BEZEICHNUNG|TITEL)\b/i, true],
  ["part_name", /^(?:NAME|DESCRIPTION)\b/i, false],
  ["revision", /^(?:REV(?:ISION)?\b\.?(?: ?(?:NO|LEVEL)\b\.?)?|REVISIONSSTAND\b)/i, true],
  ["material", /^(?:MATERIAL|MAT'?L|WERKSTOFF)(?![A-Z])\.?/i, true],
];
const OTHER = /^(?:DWG|DRAWING|SCALE|SHEET|DRAWN|CHECKED|CHK|APPROVED|APPR|APPD|ENG\b|MFG|Q\.?A\b|DATE|FINISH|SIZE|TOL|GENERAL TOL|UNLESS|WEIGHT|PROJECTION|THIRD ANGLE|FIRST ANGLE|DESIGNED|DIM|ALL DIM|QTY|QUANTITY|COMPANY|SCHOOL|CAGE|NEXT ASS|USED ON|APPLICATION|DO NOT SCALE|INTERPRET|HEAT TREAT|TREATMENT|COMMENTS|SIGNATURE|PROPRIETARY|REMOVE|BREAK|DEBUR|MA(?:SS|ß)STAB|BLATT|DATUM|GEZ|GEPR|BEARB|NORM\b|GEWICHT|OBERFL|FORMAT|ALLGEMEINTOL|FREIMA|MA(?:SS|ß)E)/i;
const labelOf = (text) => LABELS.map(([field, test, may]) => ({ field, may, m: text.match(test) })).find(({ m }) => m);
const isLabel = (text) => Boolean(labelOf(text)) || OTHER.test(text);
const MORE = /\b(?:REV|SCALE|DWG|DATE|SHEET|FINISH|SIZE|MATERIAL|TITLE)\b/i; // a second field in the same text

const FITS = {
  part_name: (t) => /[A-ZÄÖÜ]{2}/i.test(t),
  drawing_number: (t) => /\d/.test(t) && t.length <= 40 && !scaleOf(t),
  revision: (t) => /^(?:[A-Z]{1,2}|\d{1,3}|[A-Z]\d{1,2}|\d\.\d)$/i.test(t),
  material: (t) => /[A-Z\d]{2}/i.test(t),
};
// SEE NOTE 1, AS NOTED, TBD: no value, it stands somewhere else or nowhere yet.
const POINTER = /^(?:(?:SEE|SIEHE|REFER TO)(?= |$)|(?:AS )?(?:NOTED|SPECIFIED)\b|(?:AS )?PER (?:NOTES?|LIST|BOM|TABLE)\b|NOTES? ?\d*$|TB[ADC]$|TO BE (?:ADVISED|ANNOUNCED|CONFIRMED|DECIDED|DEFINED|DETERMINED)\b)/i;
const NOTE = /(?:NOTES?|HINWEIS|ANMERKUNG)(?: NO\.?)? ?(\d{1,2})$/i;
const fits = (field, t) => t.length <= 200 && FITS[field](t) && !/±/.test(t) && !DATE.test(t) && !strange(t);

// The lines around a place, as a box; null when one side is open.
function cellAt([x, y], { level, upright }) {
  const cell = [-Infinity, -Infinity, Infinity, Infinity];
  for (const b of level) {
    if (b[0] > x || b[2] < x) continue;
    if (b[1] < y) cell[1] = Math.max(cell[1], b[1]);
    else cell[3] = Math.min(cell[3], b[1]);
  }
  for (const b of upright) {
    if (b[1] > y || b[3] < y) continue;
    if (b[0] < x) cell[0] = Math.max(cell[0], b[0]);
    else cell[2] = Math.min(cell[2], b[0]);
  }
  return cell.every(Number.isFinite) ? cell : null;
}
const inside = ([x, y], c) => x > c[0] && x < c[2] && y > c[1] && y < c[3];
const level = (a, b) => Math.abs(a.r.y - b.r.y) < 0.3 * b.r.size;

// A value in the text of its label: MATERIAL: STEEL and REV 3 are clear, MATERIAL HANDLING CART and TITLE: LEVER SCALE: 1:1
// are not. null: the label stands alone.
function behind(text, { field, m }) {
  const rest = text.slice(m[0].length);
  const value = rest.replace(/^ ?[:.-]? ?/, "");
  return value ? { text: value, sure: (/^ ?:/.test(rest) || ["revision", "drawing_number"].includes(field)) && !MORE.test(value) } : null;
}

// The values that a label without one can have: [{o, sure}], from its own cell, the cell on its right, or its row.
function around(one, block, grid) {
  const cell = cellAt(one.at, grid);
  if (!cell) {
    const [o] = block.filter((v) => v !== one && level(v, one) && v.r.x0 > one.r.x1 - 1 && v.r.x0 - one.r.x1 < 10 * one.r.size).sort((a, b) => a.r.x0 - b.r.x0);
    return o && !isLabel(o.text) ? [{ o, sure: /:$/.test(one.text) }] : [];
  }
  const own = block.filter((v) => v !== one && inside(v.at, cell));
  if (own.length) return own.filter((v) => !isLabel(v.text)).map((o) => ({ o, sure: own.length === 1 }));
  const next = cellAt([cell[2] + 1, one.at[1]], grid);
  const right = next ? block.filter((v) => inside(v.at, next)) : [];
  const [o] = right;
  if (right.length !== 1 || isLabel(o.text) || !level(o, one)) return [];
  // Labels in one column and values in the next: only when another row says so too. An empty cell beside another text is no pair.
  const rows = block.some((l) => l !== one && isLabel(l.text) && Math.abs(l.r.x0 - one.r.x0) < 1 && block.some((v) => Math.abs(v.r.x0 - o.r.x0) < 1 && level(v, l) && !isLabel(v.text)));
  return [{ o, sure: rows }];
}

// {part_name, drawing_number, revision, material}, each {text, others, says}. `text` is filled in, or null; `others` are
// offered; `says`: a pointer such as SEE NOTE 1, when nothing is filled in.
export function titleOf({ runs, others, lines, way }) {
  const turn = (-way * Math.PI) / 180;
  const up = ([x, y]) => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  const block = runs.filter((r) => others.get(r) === "title").slice(0, 600).map((r) => ({ r, text: tidy(r.text), at: up(middle(r)) }));
  const boxes = block.length ? lines.map(([a, b]) => boxOf([up(a), up(b)])) : [];
  const grid = { level: boxes.filter((b) => b[3] - b[1] < 0.5 && b[2] - b[0] > 6), upright: boxes.filter((b) => b[2] - b[0] < 0.5 && b[3] - b[1] > 6) };
  const changed = changesOf(runs);
  const found = { part_name: [], drawing_number: [], revision: [], material: [] };
  const taken = new Set();
  const says = {};
  const add = (field, text, sure) => {
    if (POINTER.test(text) || (field === "material" && /^NONE$/i.test(text))) says[field] ??= text.slice(0, 60);
    else if (fits(field, text)) found[field].push({ text, sure });
  };
  for (const one of block) {
    const label = labelOf(one.text);
    if (!label || changed(one.r)) continue;
    const own = behind(one.text, label);
    if (own) add(label.field, own.text, own.sure && label.may);
    else for (const { o, sure } of around(one, block, grid)) {
      if (changed(o.r)) continue;
      add(label.field, o.text, sure && label.may);
      taken.add(o);
    }
  }
  // In a note only with a colon: MATERIAL: S235.
  for (const r of runs) {
    if (others.get(r) !== "note" || r.text.length > 200) continue;
    const text = tidy(r.text).replace(/^\d{1,2}[.)] /, "");
    const label = labelOf(text);
    const value = label?.may && text.slice(label.m[0].length).match(/^ ?: ?(.+)$/)?.[1];
    if (value && !changed(r)) add(label.field, value, !MORE.test(value));
  }
  // The note that SEE NOTE 1 names is offered: it can say more than this one thing.
  for (const [field, text] of Object.entries(says)) {
    const number = text.match(NOTE)?.[1];
    for (const r of number ? runs : []) {
      const note = others.has(r) && r.text.length <= 200 && tidy(r.text).match(/^(\d{1,2})[.)] ?(\S.*)$/);
      if (note && Number(note[1]) === Number(number) && !labelOf(note[2])) add(field, note[2], false);
    }
  }
  const bare = block.filter((o) => !taken.has(o) && !isLabel(o.text) && /[A-ZÄÖÜ]{3}/i.test(o.text) && o.text.length <= 60 && fits("part_name", o.text) && !statement(o.text).standard)
    .sort((a, b) => b.r.size - a.r.size || a.at[1] - b.at[1]).map(({ text }) => ({ text }));
  return Object.fromEntries(Object.entries(found).map(([field, list]) => {
    const sure = [...new Set(list.filter((x) => x.sure).map((x) => x.text))];
    if (sure.length === 1) return [field, { text: sure[0], others: [], says: null }];
    return [field, { text: null, others: [...new Set([...list, ...(field === "part_name" ? bare : [])].map((x) => x.text))].slice(0, 5), says: says[field] ?? null }];
  }));
}
