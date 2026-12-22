import { expect, it } from "vitest";
import { printedBasicTotal } from "../src/mpos-parser";
import type { PdfTextItem } from "../src/pdf-engine";

function read(items: PdfTextItem[], basic = 12000) {
  const cumulative = [
    { x: 95, y: 424.1, text: "Contribution" },
    { x: 95, y: 413.1, text: "Paid to Date" },
    { x: 49, y: 209.1, text: "10 / 48" },
    { x: 113, y: 209.1, text: basic === 12000 ? "120,000.00" : "240,000.00" },
  ];
  return printedBasicTotal(
    { pageCount: 8, readPageItems: (p) => (p === 3 ? items : p === 7 ? cumulative : []) },
    basic,
    10,
  );
}

const equation = { x: 44.2, y: 391.9, width: 151, text: "RM 12,000.00 x 10 Years = RM" };
const result = { x: 44.2, y: 380, text: "120,000.00" };

it.each([
  [12000, "12,000.00", "120,000.00", 120000],
  [24000, "24,000.00", "240,000.00", 240000],
] as const)(
  "reads the next line of the %i basic contribution equation in its own column",
  (basic, annual, printed, expected) => {
    expect(
      read(
        [
          { ...equation, text: "RM " + annual + " x 10 Years = RM" },
          { x: 219.1, y: 391.9, text: "Contribution payment" },
          { x: 395.1, y: 391.9, text: "Year 1: RM 215.40*" },
          { ...result, text: printed },
        ],
        basic,
      ),
    ).toBe(expected);
  },
);

it("requires a unique printed result and matching annual amount and term", () => {
  expect(read([{ ...equation, text: equation.text + " 120,000.00" }])).toBe(120000);
  expect(read([equation])).toBeUndefined();
  expect(read([equation, { ...result, text: "120" }])).toBeUndefined();
  expect(read([equation, { ...result, text: "240,000.00" }])).toBeUndefined();
  expect(read([equation, { ...result, x: 219.1 }])).toBeUndefined();
  expect(read([equation, result, { ...result, x: 91 }])).toBeUndefined();
  expect(read([equation, { ...result, text: "12,00.00" }])).toBeUndefined();
  expect(read([equation, result], 24000)).toBeUndefined();
  expect(read([{ ...equation, text: equation.text.replace("10 Years", "5 Years") }, result])).toBeUndefined();
});
