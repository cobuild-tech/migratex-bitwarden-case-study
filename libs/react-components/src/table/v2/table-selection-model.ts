export type TableSelectionConfig<T> = {
  multiple?: boolean;
  initial?: readonly T[];
  canSelect?: (row: T) => boolean;
  max?: number;
  rows: () => readonly T[];
};

type Listener = () => void;

/** Mutable selection model whose snapshots are stable for `useSyncExternalStore`. */
export class TableSelectionModel<T> {
  readonly multiSelect: boolean;
  private readonly canSelect: (row: T) => boolean;
  private rows: () => readonly T[];
  private readonly max: number;
  private current: readonly T[];
  private listeners = new Set<Listener>();

  constructor(config: TableSelectionConfig<T>) {
    this.multiSelect = config.multiple ?? false;
    this.canSelect = config.canSelect ?? (() => true);
    this.rows = config.rows;
    this.max = config.max ?? Infinity;
    const initial = (config.initial ?? []).filter(this.canSelect);
    this.current = this.multiSelect ? initial.slice(0, this.max) : initial.slice(-1);
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): readonly T[] => this.current;
  selected = (): readonly T[] => this.current;
  count = (): number => this.current.length;
  selectable = (): readonly T[] => this.rows().filter(this.canSelect);
  allSelected = (): boolean => {
    const rows = this.selectable();
    return rows.length > 0 && rows.every((row) => this.isSelected(row));
  };
  indeterminate = (): boolean =>
    this.selectable().some((row) => this.isSelected(row)) && !this.allSelected();
  full = (): boolean => this.current.length >= this.max;
  isSelected = (row: T): boolean => this.current.includes(row);
  isSelectable = (row: T): boolean => this.canSelect(row);

  /** Updates the current filtered/sorted scope without discarding selection. */
  setRows(rows: readonly T[]): void {
    this.rows = () => rows;
  }

  select(...rows: T[]): void {
    const allowed = rows.filter(this.canSelect);
    if (!allowed.length) {
      return;
    }
    if (!this.multiSelect) {
      this.set([allowed[allowed.length - 1]]);
      return;
    }
    const next = [...this.current];
    for (const row of allowed) {
      if (next.length >= this.max) {
        break;
      }
      if (!next.includes(row)) {
        next.push(row);
      }
    }
    this.set(next);
  }

  deselect(...rows: T[]): void {
    this.set(this.current.filter((row) => !rows.includes(row)));
  }

  toggle(row: T): void {
    this.isSelected(row) ? this.deselect(row) : this.select(row);
  }

  toggleAll(): void {
    if (this.full()) {
      this.clear();
    } else if (this.allSelected()) {
      this.deselect(...this.selectable());
    } else {
      this.select(...this.selectable().slice(0, this.max));
    }
  }

  clear(): void {
    this.set([]);
  }

  private set(rows: readonly T[]): void {
    if (rows.length === this.current.length && rows.every((row, i) => row === this.current[i])) {
      return;
    }
    this.current = rows;
    this.listeners.forEach((listener) => listener());
  }
}
