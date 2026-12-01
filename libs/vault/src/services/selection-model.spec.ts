import { SelectionModel as CdkSelectionModel } from "@angular/cdk/collections";

import { SelectionModel } from "./selection-model";

type Item = { id: number };
type Model = {
  selected: Item[];
  changed: { subscribe(fn: (e: { added: Item[]; removed: Item[] }) => void): unknown };
  select(...v: Item[]): boolean;
  deselect(...v: Item[]): boolean;
  setSelection(...v: Item[]): boolean;
  toggle(v: Item): boolean;
  clear(flush?: boolean): boolean;
  isSelected(v: Item): boolean;
  isEmpty(): boolean;
  hasValue(): boolean;
  sort(p?: (a: Item, b: Item) => number): void;
  isMultipleSelection(): boolean;
};

const items = [1, 2, 3, 4].map((id) => ({ id }));
/** A distinct object equal to `items[i]` under `compareWith`. */
const copy = (i: number): Item => ({ id: items[i].id });
const byId = (a: Item, b: Item) => a.id === b.id;

/** Runs the same script on a model and records every return value, read and change event. */
function trace(model: Model): unknown[] {
  const log: unknown[] = [];
  model.changed.subscribe((e) =>
    log.push({ added: e.added.map((i) => i.id), removed: e.removed.map((i) => i.id) }),
  );
  const ids = () => model.selected.map((i) => i.id);
  const step = (fn: () => unknown) => {
    let result: unknown;
    try {
      result = fn();
    } catch (e) {
      result = `throws: ${(e as Error).message}`;
    }
    log.push(result, ids(), model.hasValue(), model.isEmpty());
  };
  step(() => model.select(items[0], items[1]));
  step(() => model.select(copy(0)));
  step(() => model.isSelected(copy(1)));
  step(() => model.toggle(copy(1)));
  step(() => model.toggle(items[2]));
  step(() => model.setSelection(items[3], copy(2)));
  step(() => model.sort((a, b) => a.id - b.id));
  step(() => model.deselect(items[0]));
  step(() => model.clear(false));
  step(() => model.select(items[1]));
  step(() => model.clear());
  step(() => model.clear());
  step(() => model.isMultipleSelection());
  return log;
}

describe("SelectionModel", () => {
  it.each([
    ["multiple with compareWith", [true, [], true, byId] as const],
    ["multiple without compareWith", [true, [], true, undefined] as const],
    ["multiple without change events", [true, [items[0]], false, byId] as const],
    ["single", [false, [items[0], items[1]], true, byId] as const],
  ])("matches the CDK model (%s)", (_name, args) => {
    const [multiple, initial, emit, compare] = args;
    const ours = new SelectionModel<Item>(multiple, [...initial], emit, compare);
    const cdk = new CdkSelectionModel<Item>(multiple, [...initial], emit, compare);

    expect(trace(ours)).toEqual(trace(cdk));
  });

  it("reports itself as the change source", () => {
    const model = new SelectionModel<Item>(true);
    const sources: unknown[] = [];
    model.changed.subscribe((e) => sources.push(e.source));

    model.select(items[0]);

    expect(sources).toEqual([model]);
  });
});
