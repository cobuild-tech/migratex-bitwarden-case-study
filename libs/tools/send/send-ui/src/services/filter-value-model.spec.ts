import { FilterValueModel } from "./filter-value-model";

type Filters = { sendType: number | null; other: string };

describe("FilterValueModel", () => {
  const initial: Filters = { sendType: null, other: "a" };

  it("starts from a copy of the initial value", () => {
    const model = new FilterValueModel(initial);

    expect(model.value).toEqual(initial);
    expect(model.value).not.toBe(initial);
  });

  it("patches known keys only and emits the new value", () => {
    const model = new FilterValueModel(initial);
    const emitted: Filters[] = [];
    model.valueChanges.subscribe((v) => emitted.push(v));

    model.patchValue({ sendType: 1, unknown: true } as Partial<Filters>);

    expect(model.value).toEqual({ sendType: 1, other: "a" });
    expect(emitted).toEqual([{ sendType: 1, other: "a" }]);
  });

  it("emits on every patch, even without a change, like FormGroup.valueChanges", () => {
    const model = new FilterValueModel(initial);
    const emitted: Filters[] = [];
    model.valueChanges.subscribe((v) => emitted.push(v));

    model.patchValue({ sendType: null });
    model.patchValue({ sendType: null });

    expect(emitted).toHaveLength(2);
  });

  it("does not replay the current value to new subscribers", () => {
    const model = new FilterValueModel(initial);
    model.patchValue({ sendType: 2 });
    const emitted: Filters[] = [];

    model.valueChanges.subscribe((v) => emitted.push(v));

    expect(emitted).toEqual([]);
  });

  it("resets to the given value", () => {
    const model = new FilterValueModel(initial);
    model.patchValue({ sendType: 2 });

    model.reset(initial);

    expect(model.value).toEqual(initial);
  });
});
