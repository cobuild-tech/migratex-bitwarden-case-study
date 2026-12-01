import { Observable, Subject } from "rxjs";

/**
 * The part of an Angular `FormGroup` the Send list filters are driven through (`value`,
 * `valueChanges`, `patchValue`, `reset`), without `@angular/forms`, so the filter state also runs
 * in the React web vault. Angular templates bind their own `FormGroup` and sync it with this model
 * (see `SendListFiltersComponent`).
 *
 * Like a `FormGroup` built from `INITIAL_FILTERS`: `patchValue` only sets known keys, every
 * `patchValue` / `reset` emits the new value (even when unchanged), and each change produces a new
 * value object.
 */
export class FilterValueModel<T extends object> {
  private readonly changes = new Subject<T>();
  private current: T;

  /** Emits the value after each `patchValue` / `reset`; does not replay the current value. */
  readonly valueChanges: Observable<T> = this.changes.asObservable();

  constructor(initialValue: T) {
    this.current = { ...initialValue };
  }

  get value(): T {
    return this.current;
  }

  patchValue(value: Partial<T>): void {
    const next = { ...this.current };
    (Object.keys(value) as (keyof T)[]).forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(this.current, key)) {
        next[key] = value[key] as T[keyof T];
      }
    });
    this.setValue(next);
  }

  reset(value: T): void {
    this.setValue({ ...value });
  }

  private setValue(value: T): void {
    this.current = value;
    this.changes.next(value);
  }
}
