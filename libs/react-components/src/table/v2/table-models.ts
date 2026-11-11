import { ReactNode } from "react";

import { TABLE_COLUMN_PREFERENCES_DISK, UserKeyDefinition } from "@bitwarden/state";

import type { SortDirection, SortFn } from "../table-data-source";

export type ColumnRef<T, K extends string = string> = K & { readonly __columnRef?: T };
export type ColumnName<T, S extends string = never> = (keyof T & string) | S;
export type ColumnRefs<T, S extends string = never> = {
  readonly [K in keyof T & string]: ColumnRef<T, K>;
} & { readonly [K in S]: ColumnRef<T, K> };

export function createColumnRefs<T, S extends string = never>(): ColumnRefs<T, S> {
  return new Proxy({} as ColumnRefs<T, S>, { get: (_target, prop) => prop });
}

export class TableDef<T, S extends string = never> {
  readonly columns = createColumnRefs<T, S>();
  constructor(readonly data: readonly T[]) {}
}

export function defineTable<T, S extends string = never>(data: readonly T[]): TableDef<T, S> {
  return new TableDef<T, S>(data);
}

export type SortState<C extends string = string, T = unknown> = {
  column?: C;
  direction: SortDirection;
  fn?: SortFn<T>;
};

export function cycleSort<C extends string, T = unknown>(
  current: SortState<C, T>,
  column: C,
  defaultDirection: SortDirection = "asc",
): SortState<C, T> {
  return {
    column,
    direction:
      current.column === column ? (current.direction === "asc" ? "desc" : "asc") : defaultDirection,
  };
}

export type TablePresentation = "table" | "list";

export type TableColumn<T, K extends string = string> = {
  key: K;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  loading?: ReactNode;
  sortable?: boolean;
  removable?: boolean;
  label?: string;
  defaultSort?: SortDirection;
  sortFn?: SortFn<T>;
  width?: string;
  truncate?: boolean;
};

export type TableRowGroup<T> = {
  id: string;
  label: ReactNode;
  match: (row: T) => boolean;
  collapsible?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  description?: string;
  hideOnEmpty?: boolean;
  children?: readonly TableRowGroup<T>[];
};

export const TABLE_STATE_KEYS = Object.freeze({ vaultItems: "vault-items" } as const);
export type TableStateKey = keyof typeof TABLE_STATE_KEYS;

export interface TableColumnPreferences {
  load(key: string): readonly string[] | Promise<readonly string[]>;
  save(key: string, hidden: readonly string[]): void | Promise<void>;
  reset?(key: string): void | Promise<void>;
  /**
   * Streams the stored names for `key`, re-emitting when they or the active account change.
   * Preferred over `load` when present; returns an unsubscribe.
   */
  watch?(key: string, next: (hidden: readonly string[]) => void): () => void;
}

export type StoredTableColumnPreferences = Readonly<Record<string, readonly string[]>>;

/** The same active-user disk key used by the Angular table implementation. */
export const TABLE_COLUMN_PREFERENCES = UserKeyDefinition.record<readonly string[]>(
  TABLE_COLUMN_PREFERENCES_DISK,
  "hiddenColumns",
  { deserializer: (names) => Array.from(names), clearOn: [] },
);
