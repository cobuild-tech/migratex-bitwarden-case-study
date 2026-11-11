export type SortDirection = "asc" | "desc";
export type SortFn<T = unknown> = (a: T, b: T, direction?: SortDirection) => number;
export type TableSort<T = unknown> = {
  column?: keyof T & string;
  direction: SortDirection;
  fn?: SortFn<T>;
};
export type TableFilter<T> = (data: T) => boolean;

type Listener = () => void;

function isNumberValue(value: unknown): boolean {
  return value != null && value !== "" && !Number.isNaN(Number(value));
}

/** Framework-neutral counterpart of the legacy CDK-backed `TableDataSource`. */
export class TableDataSource<T> {
  private listeners = new Set<Listener>();
  private source: T[] = [];
  private currentSort: TableSort<T> = { direction: "asc" };
  private currentFilter: string | TableFilter<T> = () => true;
  private snapshot: T[] = [];

  filteredData: T[] = [];

  get data(): T[] {
    return this.source;
  }

  set data(value: T[]) {
    this.source = Array.isArray(value) ? value : [];
    this.recompute();
  }

  get sort(): TableSort<T> {
    return this.currentSort;
  }

  set sort(value: TableSort<T>) {
    this.currentSort = value;
    this.recompute();
  }

  setSort(value: TableSort<T>): void {
    this.sort = value;
  }

  /** Method form of the `data` setter, for callers that can't assign (React effects). */
  setData(value: T[]): void {
    this.data = value;
  }

  get filter(): string | TableFilter<T> {
    return this.currentFilter;
  }

  set filter(value: string | TableFilter<T>) {
    this.currentFilter = value;
    this.recompute();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): readonly T[] => this.snapshot;

  disconnect(): void {
    // Subscriptions own their cleanup. Clearing the shared listener set here would
    // disconnect every other mounted table using the same data source.
  }

  protected sortingDataAccessor(data: T, column: string): string | number | null | undefined {
    const value = (data as Record<string, unknown>)[column];
    if (isNumberValue(value)) {
      const numberValue = Number(value);
      return numberValue < Number.MAX_SAFE_INTEGER ? numberValue : String(value);
    }
    return value as string | number | null | undefined;
  }

  protected sortData(data: T[], sort: TableSort<T>): T[] {
    const { column, direction, fn } = sort;
    if (!column) {
      return data;
    }
    const modifier = direction === "asc" ? 1 : -1;
    return data.sort((a, b) => {
      if (fn) {
        return fn(a, b, direction) * modifier;
      }
      let aValue = this.sortingDataAccessor(a, column);
      let bValue = this.sortingDataAccessor(b, column);
      if (typeof aValue !== typeof bValue) {
        if (typeof aValue === "number") {
          aValue = String(aValue);
        }
        if (typeof bValue === "number") {
          bValue = String(bValue);
        }
      }
      if (typeof aValue === "string" && typeof bValue === "string") {
        return aValue.localeCompare(bValue) * modifier;
      }
      if (aValue == null) {
        return bValue == null ? 0 : -modifier;
      }
      if (bValue == null) {
        return modifier;
      }
      return (aValue > bValue ? 1 : aValue < bValue ? -1 : 0) * modifier;
    });
  }

  private recompute(): void {
    const predicate =
      typeof this.currentFilter === "string"
        ? TableDataSource.simpleStringFilter<T>(this.currentFilter)
        : this.currentFilter;
    this.filteredData = this.source.filter(predicate);
    this.snapshot = this.sortData([...this.filteredData], this.currentSort);
    this.listeners.forEach((listener) => listener());
  }

  static simpleStringFilter<T>(filter: string): TableFilter<T> {
    const transformed = filter.trim().toLowerCase();
    return (data) => {
      if (!filter) {
        return true;
      }
      const text = Object.keys(data as Record<string, unknown>)
        .reduce((term, key) => `${term}${String((data as Record<string, unknown>)[key])}◬`, "")
        .toLowerCase();
      return text.includes(transformed);
    };
  }
}
