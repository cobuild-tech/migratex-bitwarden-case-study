import { Observable, Subject } from "rxjs";

/** `SelectionChange` from `@angular/cdk/collections`. */
export interface SelectionChange<T> {
  /** Model that dispatched the event. */
  source: SelectionModel<T>;
  /** Options that were added to the model. */
  added: T[];
  /** Options that were removed from the model. */
  removed: T[];
}

/**
 * Framework-free port of `SelectionModel` from `@angular/cdk/collections` (Angular CDK 21, MIT),
 * so the vault batch bar runs without the CDK. Same API, change events and `compareWith` handling.
 */
export class SelectionModel<T> {
  private _selection = new Set<T>();
  private _deselectedToEmit: T[] = [];
  private _selectedToEmit: T[] = [];
  private _selected: T[] | null = null;

  /** Selected values. */
  get selected(): T[] {
    if (!this._selected) {
      this._selected = Array.from(this._selection.values());
    }
    return this._selected;
  }

  private readonly _changed = new Subject<SelectionChange<T>>();

  /** Event emitted when the value has changed (the CDK's public `Subject`, exposed read-only). */
  readonly changed: Observable<SelectionChange<T>> = this._changed.asObservable();

  constructor(
    private _multiple = false,
    initiallySelectedValues?: T[],
    private _emitChanges = true,
    public compareWith?: (o1: T, o2: T) => boolean,
  ) {
    if (initiallySelectedValues && initiallySelectedValues.length) {
      if (_multiple) {
        initiallySelectedValues.forEach((value) => this._markSelected(value));
      } else {
        this._markSelected(initiallySelectedValues[0]);
      }
      // Avoid emitting the initial selection.
      this._selectedToEmit.length = 0;
    }
  }

  /** Selects values; returns whether the selection changed. */
  select(...values: T[]): boolean {
    this._verifyValueAssignment(values);
    values.forEach((value) => this._markSelected(value));
    const changed = this._hasQueuedChanges();
    this._emitChangeEvent();
    return changed;
  }

  /** Deselects values; returns whether the selection changed. */
  deselect(...values: T[]): boolean {
    this._verifyValueAssignment(values);
    values.forEach((value) => this._unmarkSelected(value));
    const changed = this._hasQueuedChanges();
    this._emitChangeEvent();
    return changed;
  }

  /** Sets the selected values; returns whether the selection changed. */
  setSelection(...values: T[]): boolean {
    this._verifyValueAssignment(values);
    const oldValues = this.selected;
    const newSelectedSet = new Set(values.map((value) => this._getConcreteValue(value)));
    values.forEach((value) => this._markSelected(value));
    oldValues
      .filter((value) => !newSelectedSet.has(this._getConcreteValue(value, newSelectedSet)))
      .forEach((value) => this._unmarkSelected(value));
    const changed = this._hasQueuedChanges();
    this._emitChangeEvent();
    return changed;
  }

  /** Toggles a value between selected and deselected; returns whether the selection changed. */
  toggle(value: T): boolean {
    return this.isSelected(value) ? this.deselect(value) : this.select(value);
  }

  /** Clears all selected values; returns whether the selection changed. */
  clear(flushEvent = true): boolean {
    this._unmarkAll();
    const changed = this._hasQueuedChanges();
    if (flushEvent) {
      this._emitChangeEvent();
    }
    return changed;
  }

  isSelected(value: T): boolean {
    return this._selection.has(this._getConcreteValue(value));
  }

  isEmpty(): boolean {
    return this._selection.size === 0;
  }

  hasValue(): boolean {
    return !this.isEmpty();
  }

  /** Sorts the selected values with a comparator. */
  sort(predicate?: (a: T, b: T) => number): void {
    if (this._multiple && this.selected) {
      this._selected!.sort(predicate);
    }
  }

  isMultipleSelection(): boolean {
    return this._multiple;
  }

  private _emitChangeEvent(): void {
    // Clear the selected values so they can be re-cached.
    this._selected = null;
    if (this._selectedToEmit.length || this._deselectedToEmit.length) {
      this._changed.next({
        source: this,
        added: this._selectedToEmit,
        removed: this._deselectedToEmit,
      });
      this._deselectedToEmit = [];
      this._selectedToEmit = [];
    }
  }

  private _markSelected(value: T): void {
    value = this._getConcreteValue(value);
    if (!this.isSelected(value)) {
      if (!this._multiple) {
        this._unmarkAll();
      }
      if (!this.isSelected(value)) {
        this._selection.add(value);
      }
      if (this._emitChanges) {
        this._selectedToEmit.push(value);
      }
    }
  }

  private _unmarkSelected(value: T): void {
    value = this._getConcreteValue(value);
    if (this.isSelected(value)) {
      this._selection.delete(value);
      if (this._emitChanges) {
        this._deselectedToEmit.push(value);
      }
    }
  }

  private _unmarkAll(): void {
    if (!this.isEmpty()) {
      this._selection.forEach((value) => this._unmarkSelected(value));
    }
  }

  private _verifyValueAssignment(values: T[]): void {
    if (values.length > 1 && !this._multiple) {
      throw Error("Cannot pass multiple values into SelectionModel with single-value mode.");
    }
  }

  private _hasQueuedChanges(): boolean {
    return !!(this._deselectedToEmit.length || this._selectedToEmit.length);
  }

  /** With `compareWith`, the already-selected value equal to `inputValue`, else `inputValue`. */
  private _getConcreteValue(inputValue: T, selection?: Set<T>): T {
    if (!this.compareWith) {
      return inputValue;
    }
    for (const selectedValue of selection ?? this._selection) {
      if (this.compareWith(inputValue, selectedValue)) {
        return selectedValue;
      }
    }
    return inputValue;
  }
}
