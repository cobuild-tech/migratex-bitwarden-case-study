import { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo, useState } from "react";

import { withServices } from "../../../.storybook/story-services";
import { BulkActionsBar } from "../../bulk-actions-bar/bulk-actions-bar";
import { Button } from "../../button/button";
import { FilterDivider, FilterMenu, FilterToggle } from "../../filter-menu/filter-menu";
import { Layout } from "../../layout/layout";
import { SideNavProvider } from "../../navigation/side-nav";
import { Search } from "../../search/search";
import { SkeletonText } from "../../skeleton/skeleton";
import { TablePaginator } from "./table-paginator";
import type { TableColumn } from "./table-models";
import { TableToolbar } from "./table-toolbar";
import { TableV2 } from "./table-v2";

type Person = { id: number; name: string; email: string; status: "active" | "invited" };
const people: Person[] = Array.from({ length: 80 }, (_, index) => ({
  id: index,
  name: `Person ${index + 1}`,
  email: `person${index + 1}@example.com`,
  status: index % 3 ? "active" : "invited",
}));
const columns: TableColumn<Person, keyof Person & string>[] = [
  {
    key: "name",
    header: "Name",
    cell: (person) => person.name,
    sortable: true,
    defaultSort: "asc",
    removable: true,
    label: "Name",
    width: "minmax(180px, 1fr)",
  },
  {
    key: "email",
    header: "Email",
    cell: (person) => person.email,
    sortable: true,
    removable: true,
    label: "Email",
    width: "minmax(240px, 2fr)",
  },
  {
    key: "status",
    header: "Status",
    cell: (person) => person.status,
    removable: true,
    label: "Status",
    width: "120px",
  },
];

type BasicRow = { id: number; name: string; other: string };
const basicRows: BasicRow[] = Array.from({ length: 5 }, (_, id) => ({
  id,
  name: `name-${id}`,
  other: `other-${id}`,
}));
const basicColumns: TableColumn<BasicRow, keyof BasicRow>[] = [
  { key: "id", header: "Id", cell: (row) => row.id, sortable: true, defaultSort: "asc" },
  { key: "name", header: "Name", cell: (row) => row.name, sortable: true },
  { key: "other", header: "Other", cell: (row) => row.other, sortable: true },
];

function Example({ virtual = false }: { virtual?: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string | readonly string[] | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const filterValues = useMemo(() => ({ query, status, favorite }), [favorite, query, status]);
  return (
    <TableV2
      data={people}
      columns={columns}
      stateKey="vaultItems"
      selection={{ multiple: true }}
      filterValues={filterValues}
      filter={(person, filters) =>
        person.name.toLowerCase().includes(filters.query.toLowerCase()) &&
        (!filters.status || person.status === filters.status)
      }
      pageIndex={virtual ? undefined : page}
      pageSize={virtual ? undefined : pageSize}
      virtualRowHeight={virtual ? 56 : undefined}
      height={virtual ? 6 : undefined}
      toolbar={
        <TableToolbar
          search={<Search value={query} onChange={setQuery} placeholder="Search people" />}
          filters={
            <>
              <FilterMenu
                filterKey="status"
                placeholderText="Status"
                unsetLabel="All"
                options={[
                  { value: "active", label: "Active" },
                  { value: "invited", label: "Invited" },
                ]}
                value={status}
                onChange={setStatus}
              />
              <FilterToggle
                filterKey="favorite"
                label="Favorites"
                value={favorite}
                onChange={setFavorite}
                icon="bwi-star"
                iconActive="bwi-star-f"
              />
            </>
          }
          end={<button type="button">Invite</button>}
        />
      }
      paginator={
        virtual ? undefined : (
          <TablePaginator
            pageIndex={page}
            onPageIndexChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={setPageSize}
            length={people.length}
          />
        )
      }
    >
      <BulkActionsBar
        actions={[{ id: "delete", label: "Delete", icon: "bwi-trash", action: () => undefined }]}
        additionalActions={[
          { id: "export", label: "Export", icon: "bwi-download", action: () => undefined },
        ]}
      />
    </TableV2>
  );
}

type VaultRow = {
  id: number;
  name: string;
  type: "login" | "card" | "bankAccount" | "identity" | "sshKey" | "note";
  vault: "mine" | "acme";
  collectionIds: string[];
  favorite: boolean;
};
const typeOptions = [
  { value: "login", label: "Login" },
  { value: "card", label: "Card" },
  { value: "bankAccount", label: "Bank account" },
  { value: "identity", label: "Identity" },
  { value: "sshKey", label: "SSH key" },
  { value: "note", label: "Secure note" },
] as const;
const vaultRow = (
  id: number,
  name: string,
  type: VaultRow["type"],
  vault: VaultRow["vault"],
  collectionIds: string[] = [],
  favorite = false,
): VaultRow => ({ id, name, type, vault, collectionIds, favorite });
const vaultRows = [
  vaultRow(1, "Acme", "login", "acme", ["eng"], true),
  vaultRow(2, "Amazon", "login", "mine"),
  vaultRow(3, "Apple ID", "login", "mine", [], true),
  vaultRow(4, "Chase Bank", "card", "acme", ["ops"]),
  vaultRow(5, "Corporate amex", "card", "acme", ["ops", "eng"], true),
  vaultRow(6, "Datadog", "login", "acme", ["eng"]),
  vaultRow(7, "Docusign", "login", "acme", ["ops"]),
  vaultRow(8, "Recovery codes", "note", "mine", ["personal"]),
  vaultRow(9, "Wifi password", "note", "acme", ["pm"]),
  vaultRow(10, "GitHub", "login", "acme", ["eng"]),
  vaultRow(11, "Chase checking", "bankAccount", "mine"),
  vaultRow(12, "Wells Fargo savings", "bankAccount", "mine"),
  vaultRow(13, "Home address", "identity", "mine"),
  vaultRow(14, "Work identity", "identity", "acme", ["ops"]),
  vaultRow(15, "Deploy key", "sshKey", "acme", ["eng", "ci"]),
];
const collectionOptions = [
  {
    label: "Acme corporation",
    section: true,
    collapsible: true,
    options: [
      {
        value: "eng",
        label: "Engineering",
        options: [
          { value: "monitoring", label: "Monitoring" },
          {
            value: "infra",
            label: "Infrastructure",
            options: [{ value: "ci", label: "CI/CD" }],
          },
        ],
      },
      { value: "ops", label: "Operations" },
      { value: "pm", label: "Project management" },
      { value: "security", label: "Security" },
      { value: "design", label: "Design" },
      { value: "marketing", label: "Marketing" },
      { value: "sales", label: "Sales" },
    ],
  },
  {
    label: "My vault",
    section: true,
    collapsible: true,
    options: [
      { value: "personal", label: "Personal" },
      { value: "finance", label: "Finance" },
      { value: "travel", label: "Travel" },
    ],
  },
] as const;
const vaultColumns: TableColumn<VaultRow, keyof VaultRow & string>[] = [
  { key: "name", header: "Name", cell: (row) => row.name, sortable: true, defaultSort: "asc" },
  {
    key: "type",
    header: "Type",
    cell: (row) => typeOptions.find((option) => option.value === row.type)?.label ?? row.type,
    sortable: true,
    width: "150px",
  },
  {
    key: "vault",
    header: "Vault",
    cell: (row) => (row.vault === "mine" ? "My vault" : "Acme corporation"),
    width: "160px",
  },
];

function ParityExample({ compact = false }: { compact?: boolean }) {
  const [query, setQuery] = useState("");
  const table = (
    <TableV2<VaultRow, never, Record<string, unknown>>
      data={vaultRows}
      columns={vaultColumns}
      presentation="list"
      filterValues={{ search: query }}
      filter={(row, filters) => {
        const type = filters.type as VaultRow["type"] | undefined;
        const vault = filters.vault as readonly string[] | undefined;
        const collections = filters.collection as readonly string[] | undefined;
        return (
          row.name.toLowerCase().includes(query.toLowerCase()) &&
          (!type || row.type === type) &&
          (!vault?.length || vault.includes(row.vault)) &&
          (!collections?.length || collections.some((id) => row.collectionIds.includes(id))) &&
          (!filters.favorite || row.favorite)
        );
      }}
      toolbar={
        <TableToolbar
          search={
            <Search
              className="tw-flex-1"
              value={query}
              onChange={setQuery}
              placeholder="Search"
              aria-label="Search"
            />
          }
          filters={
            <>
              <FilterMenu
                filterKey="type"
                placeholderText="Type"
                unsetLabel="All"
                options={typeOptions}
              />
              <FilterDivider />
              <FilterMenu
                filterKey="vault"
                placeholderText="Vault"
                multiple
                icon="bwi-vault"
                options={[
                  { value: "mine", label: "My vault" },
                  { value: "acme", label: "Acme corporation" },
                ]}
              />
              <FilterMenu
                filterKey="collection"
                placeholderText="Collections"
                multiple
                icon="bwi-collection"
                options={collectionOptions}
              />
              <FilterToggle
                filterKey="favorite"
                label="Favorites"
                icon="bwi-star"
                iconActive="bwi-star-f"
              />
            </>
          }
          end={<Button buttonType="primary">New</Button>}
        />
      }
    />
  );
  const layout = <Layout>{table}</Layout>;
  return compact ? <div className="tw-bit-compact">{layout}</div> : layout;
}

type WidePerson = Omit<Person, "status"> & {
  status: "Active" | "Invited";
  department: string;
  role: string;
  location: string;
  updated: string;
};
const widePeople: WidePerson[] = people.slice(0, 50).map((person, index) => ({
  ...person,
  id: index + 1,
  status: index % 2 === 0 ? "Active" : "Invited",
  department: ["Engineering", "Design", "Support", "Sales"][index % 4],
  role: ["Member", "Admin", "Owner"][index % 3],
  location: ["Remote", "New York", "Berlin", "Tokyo"][index % 4],
  updated: `2026-06-${String((index % 28) + 1).padStart(2, "0")}`,
}));
const wideColumns: TableColumn<WidePerson, keyof WidePerson & string>[] = [
  { key: "id", header: "Id", cell: (person) => person.id, width: "64px" },
  {
    key: "name",
    header: "Name",
    cell: (person) => person.name,
    width: "200px",
    sortable: true,
    defaultSort: "asc",
  },
  { key: "email", header: "Email", cell: (person) => person.email, width: "240px" },
  {
    key: "department",
    header: "Department",
    cell: (person) => person.department,
    width: "160px",
    sortable: true,
  },
  { key: "role", header: "Role", cell: (person) => person.role, width: "140px" },
  { key: "location", header: "Location", cell: (person) => person.location, width: "160px" },
  {
    key: "status",
    header: "Status",
    cell: (person) => person.status,
    width: "140px",
    sortable: true,
  },
  {
    key: "updated",
    header: "Updated",
    cell: (person) => person.updated,
    width: "160px",
    sortable: true,
  },
];

const meta = {
  title: "Component Library/Table V2 (Beta)",
  component: TableV2,
  parameters: { layout: "padded" },
  decorators: [
    // The Angular stories' `positionFixedWrapperDecorator(undefined, { border: false })`.
    (Story) => (
      <div className="tw-scale-100 tw-h-screen tw-overflow-auto tw-box-content">
        <SideNavProvider>
          <Story />
        </SideNavProvider>
      </div>
    ),
    withServices({
      i18n: {
        nothingToShow: "Nothing to show",
        noMatchingItems: "No matching items",
        itemCount: (count) => `${count} items`,
        filters: "Filters",
        clearAll: "Clear all",
        done: "Done",
        customize: "Customize",
        customizeYourView: "Customize your view",
        showColumns: "Show columns",
        resetToDefault: "Reset to default",
        removeItem: (name) => `Remove ${name}`,
        selectAllRows: "Select all rows",
        selectRow: "Select row",
        all: "All",
        search: "Search",
        resetSearch: "Reset search",
        back: "Back",
        close: "Close",
        clear: "Clear",
        filter: "Filter",
        filtersSelected: (count) => `${count} selected`,
        noFiltersMatchTerm: (term) => `No filters match \u201c${term}\u201d`,
        clearSearch: "Clear search",
        oneFilterResult: "1 result",
        filterResults: (count) => `${count} results`,
      },
    }),
  ],
} satisfies Meta<typeof TableV2>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => <TableV2 data={basicRows} columns={basicColumns} />,
};
export const Virtualized: Story = { render: () => <Example virtual /> };
/** The Angular Empty and Loading stories declare plain, unsortable columns. */
const plainColumns = basicColumns.map(({ key, header, cell }) => ({ key, header, cell }));
export const Loading: Story = {
  args: {
    data: [],
    columns: [
      { ...plainColumns[0], width: "80px", loading: <SkeletonText className="tw-w-8" /> },
      plainColumns[1],
      plainColumns[2],
    ],
    loading: true,
    loadingRows: 4,
  },
};
export const Empty: Story = { args: { data: [], columns: plainColumns.slice(0, 2) } };
export const List: Story = { render: () => <ParityExample /> };
export const GroupedVirtualized: Story = {
  render: () => (
    <Layout>
      <TableV2
        data={Array.from({ length: 90 }, (_, index) => ({
          id: index + 1,
          name: `Item ${index + 1}`,
          type: (["login", "card", "note"] as const)[index % 3],
        }))}
        columns={[
          {
            key: "name",
            header: "Name",
            cell: (row) => row.name,
            sortable: true,
            defaultSort: "asc",
          },
        ]}
        presentation="list"
        virtualRowHeight={48}
        height={8}
        getRowKey={(row) => row.id}
        groups={[
          {
            id: "login",
            label: "Logins",
            match: (row) => row.type === "login",
            collapsible: true,
          },
          {
            id: "card",
            label: "Cards",
            match: (row) => row.type === "card",
            collapsible: true,
          },
          {
            id: "note",
            label: "Notes",
            match: (row) => row.type === "note",
            collapsible: true,
          },
        ]}
      />
    </Layout>
  ),
};
export const Compact: Story = {
  render: () => <ParityExample compact />,
};
export const ManyColumns: Story = {
  render: () => (
    <div className="tw-max-w-3xl">
      <TableV2
        data={widePeople}
        columns={wideColumns}
        virtualRowHeight={48}
        height={8}
        getRowKey={(person) => person.id}
      />
    </div>
  ),
};
