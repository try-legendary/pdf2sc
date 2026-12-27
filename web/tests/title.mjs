// The title block and the general tolerance (#56), on title blocks that this program makes up: several styles, inches and
// millimeters, tables and notes, English and German. What belongs to a surface, an angle, a list of changes, a date or a
// frame is never taken, and what is not clear is asked. Usage: node web/tests/title.mjs <built page>. Original code.

import assert from "node:assert/strict";
import { at, cell, check, done, general, INCH, page, rules, usual } from "./blocks.mjs";
import { app, from, put } from "./sheet.mjs";

const { carryGeneral, generalAt, generalLine, unitChanged } = await from("general.js");
const { placesOf } = await from("read-agree.js");
const { carryTitle } = await from("title-block.js");
const { typed } = await from("read-general.js");
const { byStandard } = await from("iso-tolerances.js");
const { setUnit } = await from("filled-in.js");
const { showValue } = await from("values.js");

check("the usual block is filled in", () => {
  const { work, result } = page("60", { rows: usual() });
  assert.deepEqual(work.drawing.title_block, { part_name: "COVER PLATE", drawing_number: "PD-1042", revision: "C", material: "6061-T6 ALUMINUM", scale: "1:1" });
  assert.equal(result.general.state, "none");
  assert.equal(work.drawing.general_tolerance, undefined, "none is assumed");
  assert.match(generalLine(work.drawing, result), /^The page found no general tolerance on the drawing\. None is assumed\.$/);
});
check("label and value in one text, no lines", () => {
  const notes = [["TITLE: HINGE BRACKET", 500, 460], ["DRAWING NO: 77-120", 500, 472], ["REV: 2", 500, 484], ["MATERIAL: BRASS", 500, 496], ["SCALE 1:1", 500, 508]];
  assert.deepEqual(page("60", { notes }).work.drawing.title_block, { part_name: "HINGE BRACKET", drawing_number: "77-120", revision: "2", material: "BRASS", scale: "1:1" });
});
check("labels in one column and values in the next", () => {
  const pair = (a, b) => [18, [[90, [a, 4, 12]], [200, [b, 4, 12]]]];
  const { work } = page("60", { rows: [pair("TITLE", "GUIDE RAIL"), pair("DRAWING NO.", "R-55"), pair("REVISION", "B"), pair("MATERIAL", "STEEL 1018"), pair("SCALE", "1:1")] });
  assert.deepEqual(work.drawing.title_block, { part_name: "GUIDE RAIL", drawing_number: "R-55", revision: "B", material: "STEEL 1018", scale: "1:1" });
});
check("German labels", () => {
  const { work } = page("60", { rows: [
    [28, [cell(170, "WERKSTOFF", "S235JR"), cell(170, "MASSSTAB", "1:1")]],
    [28, [cell(200, "BENENNUNG", "GRUNDPLATTE"), cell(140, "ZEICHNUNGSNR.", "GP-007")]],
  ] });
  const { part_name: name, drawing_number: number, material } = work.drawing.title_block;
  assert.deepEqual([name, number, material], ["GRUNDPLATTE", "GP-007", "S235JR"]);
});
check("a name without a label is offered, not filled in", () => {
  const { work, result } = page("60", { rows: [[40, [[340, ["LOCKING PIN", 10, 25, 16]]]], [28, [cell(170, "SCALE", "1:1"), cell(170, "DATE", "2026-01-05")]]] });
  assert.equal(work.drawing.title_block.part_name, null);
  assert.ok(result.title.part_name.others.includes("LOCKING PIN"), JSON.stringify(result.title));
});
check("two answers are offered, and an empty cell stays empty", () => {
  const { work, result } = page("60", { rows: [...usual({ material: null }), [28, [cell(340, "TITLE", "SIDE PLATE", 12)]]] });
  assert.equal(work.drawing.title_block.part_name, null);
  assert.deepEqual([...result.title.part_name.others.slice(0, 2)].sort(), ["COVER PLATE", "SIDE PLATE"]);
  assert.deepEqual([work.drawing.title_block.material, result.title.material.others], [null, []]);
});
check("the list of changes gives no revision, name or date", () => {
  const notes = [["REV", 500, 40], ["DESCRIPTION", 540, 40], ["DATE", 660, 40], ["A", 503, 52], ["ADDED HOLE", 540, 52], ["2026-03-01", 660, 52], ["B", 503, 64], ["TOLERANCE WAS ±.02", 540, 64], ["2026-04-01", 660, 64]];
  const { work, result } = page("60", { rows: usual({ rev: null }), notes });
  assert.equal(work.drawing.title_block.revision, null);
  assert.equal(work.drawing.title_block.part_name, "COVER PLATE");
  assert.equal(work.drawing.general_tolerance, undefined);
  assert.notEqual(result.general.state, "read", JSON.stringify(result.general));
});

check("inches: a table by decimals, and what each size gets", () => {
  const got = page("2.362", { rows: usual({ tolerances: INCH }), unit: "inch" });
  assert.equal(general(got).state, "read", JSON.stringify(general(got)));
  assert.deepEqual(rules(got), { decimals2: [0.01, -0.01], decimals3: [0.005, -0.005], angle: [1, -1] });
  assert.equal(at(got, "2.362"), "General tolerance ±0.005 inch, from .XXX in the title block.");
  assert.match(at(got, "120"), /^No general tolerance: none is given for sizes with no decimals\.$/);
  assert.match(generalLine(got.work.drawing, got.result), /^General tolerance, from the drawing: /);
  assert.ok(got.result.tell.some((t) => /is read:.*\.XXX ±\.005/.test(t)));
  assert.ok(!got.result.tell.some((t) => /for many sizes/.test(t)), got.result.tell.join());
});
check("words for the decimals, fractions and angles", () => {
  const got = page("60", { rows: usual({ tolerances: ["UNLESS OTHERWISE SPECIFIED", "FRACTIONS ±1/64", "TWO PLACE DECIMAL ±0.01", "THREE PLACE DECIMAL ±0.005", "ANGULAR ±0° 30'"] }), unit: "inch" });
  assert.equal(general(got).state, "read", JSON.stringify(general(got)));
  assert.deepEqual(rules(got), { fraction: [1 / 64, -1 / 64], decimals2: [0.01, -0.01], decimals3: [0.005, -0.005], angle: [0.5, -0.5] });
});
for (const [name, words, standard, value, above] of [
  ["one value in a note", "±0.2 IF NOT GIVEN", null, "±0.2"],
  ["a value with its words", "GENERAL TOLERANCES ±0.3", null, "±0.3"],
  ["two limits", "TOLERANCES UNLESS OTHERWISE STATED +0.2 -0.1", null, "+0.2 -0.1"],
  ["a general note below another one", "GENERAL TOLERANCES ±0.3", null, "±0.3", "BREAK SHARP EDGES"],
  ["a German note", "ALLGEMEINTOLERANZEN ±0.1", null, "±0.1"],
  ["ISO 2768", "GENERAL TOLERANCES ISO 2768-mK", "ISO 2768-mK", "±0.3"],
  ["DIN ISO 2768 m", "ALLGEMEINTOLERANZEN DIN ISO 2768 - m", "ISO 2768-m", "±0.3"],
  ["ISO 13920", "GENERAL TOLERANCES ISO 13920-B", "ISO 13920-B", "±2"],
]) {
  check(name, () => {
    const got = page("60", { notes: [[words, 480, 60], ...(above ? [[above, 480, 51]] : [])] });
    assert.equal(general(got).state, "read", JSON.stringify(general(got)));
    assert.equal(got.work.drawing.general_tolerance.standard, standard);
    assert.ok(at(got, "60").startsWith(`General tolerance ${value} mm, `), at(got, "60"));
    assert.match(at(got, "60"), /on the drawing\.$/);
  });
}
check("its own tolerance wins", () => {
  const got = page("60 ±0.05", { notes: [["GENERAL TOLERANCES ±0.3", 480, 60]] });
  assert.equal(generalAt(got.work.dimensions.find((d) => d.value === 60), got.work.drawing), "");
});
for (const [name, number, why] of [["a fit", "60 H7", /a fit/], ["for reference", "(60)", /only for reference/], ["MAX", "60 MAX", /MAX or MIN/]]) {
  check(`none for ${name}`, () => {
    const got = page(number, { notes: [["GENERAL TOLERANCES ±0.3", 480, 60]] });
    const d = got.work.dimensions.find((x) => x.value === 60);
    assert.match(generalAt(d, got.work.drawing), why);
    if (number === "(60)") assert.equal(d.role, "reference");
  });
}

// What is no general tolerance, or none that is clear: nothing is filled in. `state`: what the page then says.
const TRAPS = [
  ["a surface", [["FINISH 3.2 ALL OVER", 480, 60]], "none"],
  ["a surface with a ±", [["PLATING THICKNESS ±0.005", 480, 60]], "none"],
  ["unless specified, of a surface", [["UNLESS OTHERWISE SPECIFIED FINISH 125", 480, 60]], "none"],
  ["an angle alone", [["DRAFT ±1°", 480, 60]], "none"],
  ["a tolerance of a hole", [["HOLE TOLERANCE ±0.05", 480, 60]], "doubt"],
  ["a word without a value", [["TOLERANCES", 480, 60]], "doubt"],
  ["two values", [["GENERAL TOLERANCES ±0.3", 480, 60], ["GENERAL TOLERANCES ±0.1", 480, 80]], "doubt"],
  ["a class that does not exist", [["GENERAL TOLERANCES ISO 2768-x", 480, 60]], "doubt"],
  ["a value and a standard", [["GENERAL TOLERANCES ±0.3", 480, 60], ["GENERAL TOLERANCES ISO 2768-m", 480, 80]], "doubt"],
  ["a zero", [["GENERAL TOLERANCES ±0", 480, 60]], "doubt"],
  ["both units", [["TOLERANCES ±.01 INCH", 480, 60]], "doubt"],
  ["a table with another name", [["TOLERANCES", 510, 60], ["HOLES", 480, 70], ["±0.05", 512, 70]], "doubt"],
  ["a line above that it can belong to", [["HOLE POSITIONS", 480, 60], ["TOLERANCE ±0.05", 480, 69]], "doubt"],
  ["words that go on below", [["TOLERANCE ±0.05", 480, 60], ["ON HOLES ONLY", 480, 69]], "doubt"],
  ["a date", [["TOLERANCES 12-05-2026", 480, 60]], "doubt"],
];
for (const [name, notes, state] of TRAPS) {
  check(`never taken: ${name}`, () => {
    const got = page("60", { notes });
    assert.equal(got.work.drawing.general_tolerance, undefined, JSON.stringify(general(got)));
    assert.equal(general(got).state, state, JSON.stringify(general(got)));
    if (state === "doubt") assert.match(at(got, "60"), /^General tolerance: not clear /, "the size asks");
    else assert.equal(at(got, "60"), "");
  });
}
check("names in one column and values in the next, and words that go on for all", () => {
  const got = page("60", { notes: [["TOLERANCES", 480, 60], ["LINEAR", 480, 70], ["±0.4", 520, 70], ["ANGULAR", 480, 80], ["±2°", 520, 80], ["FOR ALL DIMENSIONS", 480, 90]] });
  assert.equal(general(got).state, "read", JSON.stringify(general(got)));
  assert.deepEqual(rules(got), { all: [0.4, -0.4], angle: [2, -2] });
});
check("a ± alone in the title block is asked", () => {
  const got = page("60", { rows: [...usual(), [20, [[340, ["±0.4", 10, 13]]]]] });
  assert.equal(general(got).state, "doubt", JSON.stringify(general(got)));
});
check("a tolerance frame is no general tolerance", () => {
  const got = page("60", { more: (c) => {
    for (const [a, b] of [[300, 320], [320, 350], [350, 365]]) c.lines.push([[a, 80], [b, 80], false], [[a, 94], [b, 94], false], [[a, 80], [a, 94], false], [[b, 80], [b, 94], false]);
    c.texts.push(put("±", 306, 91, 8), put("0.1", 326, 91, 8), put("A", 354, 91, 8));
  } });
  assert.equal(got.work.drawing.general_tolerance, undefined);
});

check("the decimals stay as they are", () => {
  for (const [text, n] of [[".500", 3], ["2.40", 2], ["Ø.250", 3], ["40", 0], ["R5", 0], ["12,50", 2], ["0,125", 3], ["3 7/16", "fraction"], ["1,250", null], ["10 x 60", null]]) assert.equal(placesOf(text), n, text);
  const got = page(".500", { unit: "inch" });
  const d = got.work.dimensions.find((x) => x.value === 0.5);
  assert.equal(d.text, ".500");
  assert.equal(showValue(d), ".500 inch");
});
check("what a person types", () => {
  assert.deepEqual(typed(".XX ±.01 .XXX ±.005", "inch").rules.map((r) => [r.places, r.upper]), [[2, 0.01], [3, 0.005]]);
  assert.equal(typed("iso 2768-M", "mm").standard, "ISO 2768-m");
  assert.deepEqual(typed("±0.2", "mm").rules, [{ for: "all", places: null, upper: 0.2, lower: -0.2 }]);
  for (const wrong of ["", "0.2", "about ±0.2", "±0", "±0.2 ISO 2768-m", ".XX ±.01 .XX ±.02", "±.01 inch", "ISO 2768-z"]) assert.ok(typed(wrong, "mm").error, wrong);
});
check("the tables of the two standards", () => {
  const limit = (standard, value) => byStandard(standard, { kind: "length", value, unit: "mm" }).tolerance?.upper;
  for (const [standard, value, upper] of [["ISO 2768-m", 6, 0.1], ["ISO 2768-m", 6.1, 0.2], ["ISO 2768-f", 120, 0.15], ["ISO 2768-c", 401, 2], ["ISO 2768-v", 30, 1], ["ISO 2768-v", 3, undefined], ["ISO 2768-f", 2500, undefined], ["ISO 2768-m", 0.4, undefined], ["ISO 13920-A", 2, undefined], ["ISO 13920-A", 2.1, 1], ["ISO 13920-A", 30, 1], ["ISO 13920-B", 121, 2], ["ISO 13920-D", 25000, 40]]) assert.equal(limit(standard, value), upper, `${standard} ${value}`);
  for (const d of [{ kind: "angle", value: 45, unit: "degree" }, { kind: "radius", value: 5, unit: "mm" }, { kind: "length", value: 5, unit: "inch" }]) assert.ok(byStandard("ISO 2768-m", d).none);
  assert.ok(byStandard("ISO 2768", { kind: "length", value: 5, unit: "mm" }).none);
});
check("an assumed one is called so, and goes with its unit", () => {
  const got = page("60", { rows: usual() });
  got.work.drawing.general_tolerance = { from: "assumed", text: "ISO 2768-m", ...typed("ISO 2768-m", "mm") };
  assert.equal(at(got, "60"), "ASSUMED ±0.3 mm, from ISO 2768-m: not on the drawing.");
  assert.match(generalLine(got.work.drawing, got.result), /ASSUMED, not on the drawing: ISO 2768-m/);
  setUnit(got.work, "inch");
  assert.equal(got.work.drawing.general_tolerance, undefined);
});
check("a read one that names its unit goes with it, another one stays", () => {
  for (const [words, stays] of [["TOLERANCES ±0.2 mm", false], ["TOLERANCES ±0.2", true]]) {
    const got = page("60", { notes: [[words, 480, 60]] });
    assert.ok(got.work.drawing.general_tolerance, words);
    got.work.drawing.unit = "inch";
    app.result = got.result;
    unitChanged(got.work);
    assert.equal(Boolean(got.work.drawing.general_tolerance), stays, words);
  }
});
check("another page: what was typed goes along, what was read does not", () => {
  const field = (text) => ({ text, others: [] });
  const none = { part_name: null, drawing_number: null, revision: null, material: null, scale: null };
  const was = { part_name: field("COVER"), drawing_number: field("7"), revision: field(null), material: field(null) };
  const now = carryTitle({ ...none, part_name: "COVER", drawing_number: "8", scale: "1:2" }, was, { ...none, part_name: "PIN" });
  assert.deepEqual(now, { ...none, part_name: "PIN", drawing_number: "8", scale: "1:2" });
});

// A sheet that contradicts itself about a size that stands on it: each side is offered as a whole, and none is taken.
for (const [name, notes, sides, number = "76.20"] of [
  ["one for all, and a table", [["ALL TOLERANCES ±0.05", 480, 60], ["TWO PLACE DECIMAL ±0.5", 480, 80], ["THREE PLACE DECIMAL ±0.02", 480, 90], ["ANGLES ±1°", 480, 100]], [["all", "angle"], ["angle", "decimals2", "decimals3"]]],
  ["for all decimals, and for three", [["TOLERANCES DECIMALS ±0.2", 480, 60], ["TOLERANCES .XXX ±0.1", 480, 80]], [["decimals"], ["decimals3"]], "76.200"],
  ["for all, and for fractions", [["TOLERANCES ±0.2", 480, 60], ["TOLERANCES FRACTIONS ±1/64", 480, 80]], [["all"], ["fraction"]], "3 3/8"],
]) {
  check(`it differs: ${name}`, () => {
    const got = page(number, { notes });
    assert.equal(general(got).state, "doubt", JSON.stringify(general(got)));
    assert.equal(got.work.drawing.general_tolerance, undefined);
    const { doubts } = general(got);
    assert.ok(doubts.every((d) => d.why === "two"), JSON.stringify(doubts));
    assert.deepEqual(doubts.map((d) => d.use.rules.map((r) => r.for + (r.places ?? "")).sort()).sort(), sides.sort());
  });
}
check("one for all and a table that say the same are no doubt", () => {
  const got = page("76.20", { notes: [["ALL TOLERANCES ±0.05", 480, 60], ["TWO PLACE DECIMAL ±0.05", 480, 80]] });
  assert.equal(general(got).state, "read", JSON.stringify(general(got)));
});
for (const [name, notes] of [
  ["values on the left of their names", [["TOLERANCES", 480, 60], ["±0.5", 480, 70], [".XX", 505, 70], ["±0.05", 480, 80], [".XXX", 505, 80]]],
  ["a value on the left of a word", [["TOLERANCES", 480, 60], ["±0.5", 480, 70], ["HOLES", 505, 70]]],
  ["a second value without a name", [["TOLERANCES", 480, 60], ["LINEAR", 480, 70], ["±0.4", 520, 70], ["±0.1", 520, 80]]],
  ["names for decimals without a value", [["TOLERANCES ±0.4", 480, 60], [".XXX", 480, 70]]],
  ["values without a sign", [["UNLESS OTHERWISE SPECIFIED", 480, 60], [".XX = .01", 480, 70], [".XXX = .005", 480, 80]]],
  ["values without a sign, apart", [["UNLESS OTHERWISE SPECIFIED", 480, 60], [".XX", 480, 70], [".01", 510, 70]]],
  ["values without a sign, farther apart", [["UNLESS OTHERWISE SPECIFIED", 480, 60], [".XX", 480, 70], [".01", 540, 70]]],
  ["a note close to a size", [["TOLERANCES ±0.3", 170, 312]]],
  ["words for the decimals and no sign", [["THREE PLACE DECIMAL = .005", 480, 60]]],
]) {
  check(`asked, not left out: ${name}`, () => {
    const got = page("76.200", { notes });
    assert.equal(general(got).state, "doubt", JSON.stringify(general(got)));
    assert.equal(got.work.drawing.general_tolerance, undefined);
  });
}
check("a count of places is no tolerance", () => {
  assert.equal(general(page("60", { notes: [["4X 3/8-16 UNC 2 PLACES", 480, 60]] })).state, "none");
});
check("two tolerances for angles: the others are read, and each angle says it", () => {
  const got = page("60", { rows: usual({ tolerances: ["UNLESS OTHERWISE SPECIFIED", "THREE PLACE DECIMAL ±.005", "ANGULAR: MACH ±1° BEND ±2°"] }), unit: "inch" });
  assert.equal(general(got).state, "read", JSON.stringify(general(got)));
  assert.deepEqual(rules(got), { decimals3: [0.005, -0.005] });
  const angle = { kind: "angle", value: 45, text: "45°", unit: "degree", tolerance: null, name: null };
  assert.match(generalAt(angle, got.work.drawing), /^No general tolerance: .*ANGULAR: MACH ±1° BEND ±2°/);
  assert.equal(general(page("60", { notes: [["ANGULAR: MACH ±1° BEND ±2°", 480, 60]] })).state, "doubt");
});
check("a picture on the page can hold the block, and the page says so", () => {
  const got = page("60", { more: (c) => { c.pictures = 0.4; } });
  assert.match(generalLine(got.work.drawing, got.result), /^The page found no general tolerance on the drawing\. None is assumed\. A picture .* not read/);
});
check("Placeholders are not materials; a note may provide one", () => {
  for (const [words, note, text, others] of [
    ["SEE NOTE 1", "1. ALUMINUM 6061-T6", null, ["ALUMINUM 6061-T6"]],
    ["SEE NOTES", "MATERIAL: ALUMINUM 6061", "ALUMINUM 6061", []],
    ["SEE NOTE 2", "1. ALUMINUM 6061-T6", null, []],
    ["AS NOTED", null, null, []],
    ["SIEHE HINWEIS 1", "1. S235JR", null, ["S235JR"]],
    ["TBD", null, null, []],
    ["NONE", null, null, []],
    ["none", null, null, []],
    ["NONE STEEL", null, "NONE STEEL", []],
    ["TO BE DETERMINED", null, null, []],
  ]) {
    const { work, result } = page("60", { rows: usual({ material: words }), notes: note ? [[note, 480, 60]] : [] });
    assert.deepEqual([work.drawing.title_block.material, result.title.material.others, result.title.material.says], [text, others, text ? null : words], words);
  }
});
check("another page: what the person said goes along, what page 1 says is only offered", () => {
  const mine = { from: "person", text: "±0.07", ...typed("±0.07", "mm") };
  for (const [was, now] of [[null, undefined], [mine, mine], [{ ...mine, from: "assumed" }, { ...mine, from: "assumed" }]]) {
    const one = page("60", { notes: [["GENERAL TOLERANCES ±0.3", 480, 60]] });
    if (was) one.work.drawing.general_tolerance = was;
    const two = page("60");
    two.work.drawing.page.number = 2;
    app.work = one.work;
    carryGeneral(one.work, one.result, two.work);
    app.work = two.work;
    assert.deepEqual(two.work.drawing.general_tolerance, now);
    assert.match(generalLine(two.work.drawing, two.result), now ? /±0\.07/ : /found no general tolerance on this page\. None is assumed\. Page 1 says: GENERAL TOLERANCES ±0\.3\./);
  }
});

done("title block and general tolerance");
