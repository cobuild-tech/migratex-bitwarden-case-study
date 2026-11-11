import { Meta, StoryObj } from "@storybook/react-vite";

import { SortableHeader, TableCell, VirtualTable } from "./table";
import { TableDataSource } from "./table-data-source";

type Row = { id: number; name: string; other: string };

const meta = {
  title: "Component Library/Table",
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const data2 = new TableDataSource<Row>();
data2.data = [...Array(100).keys()].map((i) => ({
  id: i,
  name: `name-${i}`,
  other: `other-${i}`,
}));

/** Mirrors the Angular `Scrollable` story; React v1 scrolls inside a fixed-height viewport. */
export const Scrollable: Story = {
  render: () => (
    <VirtualTable
      dataSource={data2}
      rowSize={43}
      height={430}
      getKey={(row) => row.id}
      header={
        <tr>
          <SortableHeader dataSource={data2} column="id">
            Id
          </SortableHeader>
          <SortableHeader dataSource={data2} column="name">
            Name
          </SortableHeader>
          <SortableHeader dataSource={data2} column="other" sortFn={(a, b) => a.id - b.id}>
            Other
          </SortableHeader>
        </tr>
      }
    >
      {(row) => (
        <>
          <TableCell>{row.id}</TableCell>
          <TableCell>{row.name}</TableCell>
          <TableCell>{row.other}</TableCell>
        </>
      )}
    </VirtualTable>
  ),
};
