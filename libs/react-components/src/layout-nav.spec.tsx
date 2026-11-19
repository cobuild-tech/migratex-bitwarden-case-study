import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Accordion, AccordionGroup } from "./accordion/accordion";
import { Breadcrumb, Breadcrumbs } from "./breadcrumbs/breadcrumbs";
import { disclosureTriggerProps, Disclosure, useDisclosure } from "./disclosure/disclosure";
import { Header } from "./header/header";
import {
  NavGroup,
  NavItem,
  SideNav,
  SideNavProvider,
  resolveArrowStep,
} from "./navigation/side-nav";
import { Step, Stepper } from "./stepper/stepper";
import { Tab, TabGroup } from "./tabs/tabs";

describe("u10 layout and navigation", () => {
  it("selects tabs without emitting on initial render and supports arrow focus", async () => {
    const user = userEvent.setup();
    const changed = jest.fn();
    render(
      <TabGroup onSelectedTabChange={changed}>
        <Tab label="One">First</Tab>
        <Tab label="Disabled" disabled>
          Never
        </Tab>
        <Tab label="Three">Third</Tab>
      </TabGroup>,
    );
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "Three" }));
    expect(screen.getByText("Third")).toBeVisible();
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ index: 2 }));
    screen.getByRole("tab", { name: "One" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Three" })).toHaveFocus();
  });

  it("keeps only one accordion open in a single-select group", async () => {
    const user = userEvent.setup();
    render(
      <AccordionGroup singleSelect>
        <Accordion title="First">A</Accordion>
        <Accordion title="Second">B</Accordion>
      </AccordionGroup>,
    );
    await user.click(screen.getByRole("button", { name: "First" }));
    await user.click(screen.getByRole("button", { name: "Second" }));
    expect(screen.getByRole("button", { name: "First" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Second" })).toHaveAttribute("aria-expanded", "true");
  });

  it("notifies a controlled accordion when a single-select sibling replaces it", async () => {
    const user = userEvent.setup();
    const closeFirst = jest.fn();
    render(
      <AccordionGroup singleSelect>
        <Accordion title="First" open onOpenChange={closeFirst}>
          A
        </Accordion>
        <Accordion title="Second">B</Accordion>
      </AccordionGroup>,
    );
    await user.click(screen.getByRole("button", { name: "Second" }));
    expect(closeFirst).toHaveBeenCalledWith(false);
  });

  it("links disclosure trigger state to the controlled region", async () => {
    function Example() {
      const state = useDisclosure();
      return (
        <>
          <button {...disclosureTriggerProps(state)}>Toggle</button>
          <Disclosure state={state}>Details</Disclosure>
        </>
      );
    }
    const user = userEvent.setup();
    render(<Example />);
    expect(screen.getByText("Details").closest("bit-disclosure")).toHaveClass("tw-hidden");
    await user.click(screen.getByRole("button", { name: "Toggle" }));
    expect(screen.getByRole("button", { name: "Toggle" })).toHaveAttribute("aria-expanded", "true");
  });

  it("renders the active breadcrumb as current and truncates a lone crumb", () => {
    render(
      <Breadcrumbs>
        <Breadcrumb active>Current</Breadcrumb>
      </Breadcrumbs>,
    );
    expect(screen.getByText("Current").closest("span[aria-current='page']")).toBeInTheDocument();
    expect(
      screen.getByText("Current").closest("bit-breadcrumbs")?.querySelector(".tw-shrink"),
    ).toBeInTheDocument();
  });

  it("allows only the next step after completing the current step", async () => {
    const user = userEvent.setup();
    render(
      <Stepper>
        <Step label="One" completed>
          A
        </Step>
        <Step label="Two">B</Step>
        <Step label="Three">C</Step>
      </Stepper>,
    );
    expect(screen.getByRole("button", { name: /Three/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Two/ }));
    expect(screen.getByText("B")).toBeVisible();
  });

  it("supports collapsed side-nav keyboard expansion and accessible labels", () => {
    expect(resolveArrowStep("ArrowRight", 18.5, false)).toEqual({ action: "expand" });
    render(
      <SideNavProvider>
        <SideNav>
          <NavItem text="Vault" icon="bwi-lock" />
        </SideNav>
      </SideNavProvider>,
    );
    expect(screen.getByRole("button", { name: "Vault" })).toBeInTheDocument();
    const separator = screen.getByRole("separator");
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(screen.getByRole("separator")).toHaveAttribute(
      "aria-valuenow",
      expect.not.stringMatching(/^0$/),
    );
  });

  it("persists keyboard width commits", () => {
    localStorage.clear();
    render(
      <SideNavProvider defaultOpen>
        <SideNav>
          <NavItem text="Vault" />
        </SideNav>
      </SideNavProvider>,
    );
    fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
    expect(localStorage.getItem("bit-side-nav-width")).toBe("19.5");
  });

  it("automatically promotes an active breadcrumb to the sole page heading", () => {
    render(
      <Header
        title="Fallback"
        titleSuffix={<span>Suffix</span>}
        breadcrumbs={
          <Breadcrumbs>
            <Breadcrumb href="#home">Home</Breadcrumb>
            <Breadcrumb active>Current</Breadcrumb>
          </Breadcrumbs>
        }
      />,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Current" })).toBeInTheDocument();
    expect(screen.getByText("Suffix")).toBeInTheDocument();
  });

  it("opens and closes a NavGroup from its open input, still toggled by the user", () => {
    const group = (open?: boolean) => (
      <SideNavProvider defaultOpen storageKey={null}>
        <NavGroup text="Acme" open={open}>
          <NavItem text="Child" href="#/child" />
        </NavGroup>
      </SideNavProvider>
    );
    const { rerender } = render(group(false));
    const body = () => document.querySelector('[aria-label="Acme submenu"]')!;
    expect(body()).not.toBeVisible();
    rerender(group(true));
    expect(body()).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Acme" }));
    expect(body()).not.toBeVisible();
  });

  it("keeps a NavGroup row's link and toggles only from its chevron when toggling is disabled", () => {
    render(
      <SideNavProvider defaultOpen storageKey={null} version="vfo1">
        <NavGroup text="Folder" href="#/folder" active disableToggleOnClick>
          <NavItem text="Child" href="#/child" />
        </NavGroup>
      </SideNavProvider>,
    );
    const row = screen.getByRole("link", { name: "Folder" });
    expect(row).toHaveAttribute("href", "#/folder");
    expect(row).toHaveAttribute("aria-current", "page");
    fireEvent.click(row);
    const body = document.querySelector('[aria-label="Folder submenu"]')!;
    expect(body).not.toBeVisible();
    const chevron = screen.getByRole("button", { name: "Folder" });
    fireEvent.click(chevron);
    expect(chevron).toHaveAttribute("aria-expanded", "true");
    expect(body).toBeVisible();
  });
});
