/**
 * Bag rules shared by every app. The rules themselves live on Catalogue (priceBag, addLine,
 * setLineQty, lineProblem); these wrappers run them against the seed catalogue, for the
 * proof-of-concept cookie bag and tests only. The store uses its database catalogue.
 */
import type { BagLine } from "./bag-types";
import { seedCatalogue } from "./catalogue/seed";

export * from "./bag-types";

export const lineProblem = (line: { slug: string; option?: string | undefined }) => seedCatalogue.lineProblem(line);
export const priceBag = (lines: readonly BagLine[]) => seedCatalogue.priceBag(lines);
export const addLine = (lines: readonly BagLine[], add: BagLine) => seedCatalogue.addLine(lines, add);
export const setLineQty = (lines: readonly BagLine[], key: string, qty: number) => seedCatalogue.setLineQty(lines, key, qty);
