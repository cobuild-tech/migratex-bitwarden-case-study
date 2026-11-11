import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SortableHeader, Table, TableCell, TableHeaderCell, TableRow, VirtualTable } from "./table";
import { TableDataSource } from "./table-data-source";

type Row = { name: string; count: number | null };

describe("table v1", () => {
  it("filters case-insensitively and sorts numeric values", () => {
    const source = new TableDataSource<Row>();
    source.data = [
      { name: "Zulu", count: 2 },
      { name: "alpha", count: 10 },
    ];
    source.filter = " ALP ";
    expect(source.filteredData).toEqual([{ name: "alpha", count: 10 }]);
    source.filter = "";
    source.sort = { column: "count", direction: "desc" };
    expect(source.getSnapshot().map((row) => row.count)).toEqual([10, 2]);
  });

  it("cycles a sortable header and renders through the data source", async () => {
    const user = userEvent.setup();
    const source = new TableDataSource<Row>();
    source.data = [
      { name: "B", count: 2 },
      { name: "A", count: 1 },
    ];
    render(
      <Table
        dataSource={source}
        header={
          <TableRow>
            <SortableHeader dataSource={source} column="name">
              Name
            </SortableHeader>
          </TableRow>
        }
      >
        {(rows) =>
          rows.map((row) => (
            <TableRow key={row.name}>
              <TableCell>{row.name}</TableCell>
            </TableRow>
          ))
        }
      </Table>,
    );
    await user.click(screen.getByRole("button", { name: /Name/ }));
    expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["A", "B"]);
    expect(screen.getByRole("columnheader")).toHaveAttribute("aria-sort", "ascending");
  });

  it("renders the scroll host as a block so its fixed height applies", () => {
    const { container } = render(
      <VirtualTable data={[]} rowSize={20} height={100}>
        {() => null}
      </VirtualTable>,
    );
    expect(container.querySelector("bit-table-scroll")).toHaveClass("tw-block");
  });

  it("lets virtual rows take their content height like cdkVirtualFor", () => {
    render(
      <VirtualTable data={[{ name: "Row", count: 1 }]} rowSize={54} height={100}>
        {(row) => <TableCell>{row.name}</TableCell>}
      </VirtualTable>,
    );
    expect(screen.getByText("Row").closest("tr")?.style.height).toBe("");
  });

  it("with scrollLayout, windows rows against the page scroller and has no own scroll box", () => {
    const data = Array.from({ length: 100 }, (_, count) => ({ name: `Row ${count}`, count }));
    const scroller = document.createElement("main");
    scroller.className = "cdk-virtual-scrollable";
    document.body.appendChild(scroller);
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 100 });
    scroller.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    let bodyTop = 0;
    const rectSpy = jest
      .spyOn(HTMLTableSectionElement.prototype, "getBoundingClientRect")
      .mockImplementation(() => ({ top: bodyTop }) as DOMRect);
    try {
      const { container } = render(
        <VirtualTable data={data} rowSize={20} scrollLayout overscan={0}>
          {(row) => <TableCell>{row.name}</TableCell>}
        </VirtualTable>,
        { container: scroller },
      );
      const host = container.querySelector("bit-table-scroll") as HTMLElement;
      expect(host.style.height).toBe("");
      expect(host.querySelector("div")).not.toHaveClass("tw-overflow-auto");
      expect(host.querySelector("thead")).not.toHaveClass("tw-sticky");
      expect(screen.getByText("Row 0")).toBeInTheDocument();

      // The page scrolled the table body 1000px above the scroller's top edge.
      bodyTop = -1000;
      act(() => {
        fireEvent.scroll(scroller);
      });
      expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
        "Row 50",
        "Row 51",
        "Row 52",
        "Row 53",
        "Row 54",
      ]);
    } finally {
      rectSpy.mockRestore();
      scroller.remove();
    }
  });

  it("styles header cells like th[bitCell]", () => {
    render(
      <table>
        <thead>
          <tr>
            <TableHeaderCell className="tw-w-12">Name</TableHeaderCell>
          </tr>
        </thead>
      </table>,
    );
    const th = screen.getByRole("columnheader", { name: "Name" });
    expect(th).toHaveAttribute("bitcell");
    expect(th).toHaveClass("tw-w-12", "tw-p-3", "has-[[biticonbutton]]:tw-py-1");
  });

  it("windows virtual rows at the middle and exact end without gaps or duplicates", () => {
    const data = Array.from({ length: 100 }, (_, count) => ({ name: `Row ${count}`, count }));
    const { container } = render(
      <VirtualTable data={data} rowSize={20} height={100} overscan={0}>
        {(row) => <TableCell>{row.name}</TableCell>}
      </VirtualTable>,
    );
    expect(screen.getByText("Row 0")).toBeInTheDocument();
    const viewport = container.querySelector("bit-table-scroll > div") as HTMLDivElement;
    Object.defineProperty(viewport, "scrollTop", {
      configurable: true,
      value: 1000,
      writable: true,
    });
    fireEvent.scroll(viewport);
    expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "Row 50",
      "Row 51",
      "Row 52",
      "Row 53",
      "Row 54",
    ]);
    expect(screen.queryByText("Row 0")).not.toBeInTheDocument();

    viewport.scrollTop = 1900;
    fireEvent.scroll(viewport);
    expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "Row 95",
      "Row 96",
      "Row 97",
      "Row 98",
      "Row 99",
    ]);
    expect(container.querySelectorAll('tr[aria-hidden="true"]')).toHaveLength(1);
  });

  it("does not disconnect other consumers when one table unmounts", () => {
    const source = new TableDataSource<Row>();
    source.data = [{ name: "A", count: 1 }];
    const rowsFor = (current: readonly Row[]) =>
      current.map((row) => (
        <TableRow key={row.name}>
          <TableCell>{row.name}</TableCell>
        </TableRow>
      ));
    const { rerender } = render(
      <>
        <Table dataSource={source}>{rowsFor}</Table>
        <Table dataSource={source}>{rowsFor}</Table>
      </>,
    );
    rerender(<Table dataSource={source}>{rowsFor}</Table>);
    act(() => {
      source.data = [{ name: "B", count: 2 }];
    });
    expect(screen.getByRole("cell", { name: "B" })).toBeInTheDocument();
  });
});
