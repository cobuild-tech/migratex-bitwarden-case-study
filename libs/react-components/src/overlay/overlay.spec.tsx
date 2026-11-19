import { overlayContainer } from "./overlay";

describe("overlayContainer", () => {
  function addContainer(ariaHidden?: string): HTMLElement {
    const el = document.createElement("div");
    el.classList.add("cdk-overlay-container");
    if (ariaHidden != null) {
      el.setAttribute("aria-hidden", ariaHidden);
    }
    document.body.appendChild(el);
    return el;
  }

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("creates a container when there is none", () => {
    const container = overlayContainer();

    expect(container.parentElement).toBe(document.body);
    expect(container.classList).toContain("cdk-overlay-container");
    expect(overlayContainer()).toBe(container);
  });

  it("reuses the only existing container", () => {
    const existing = addContainer();

    expect(overlayContainer()).toBe(existing);
    expect(document.querySelectorAll(".cdk-overlay-container")).toHaveLength(1);
  });

  it("skips a container a modal dialog hid and uses the dialog's container", () => {
    addContainer("true"); // React's, created first; hidden by the CDK modal
    const cdk = addContainer(); // CDK's, holding the open dialog

    expect(overlayContainer()).toBe(cdk);
  });

  it("uses the latest container when none is hidden", () => {
    addContainer();
    const latest = addContainer();

    expect(overlayContainer()).toBe(latest);
  });

  it("falls back to the latest container when all are hidden", () => {
    addContainer("true");
    const latest = addContainer("true");

    expect(overlayContainer()).toBe(latest);
  });

  it("ignores containers that are not direct children of body", () => {
    const wrapper = document.createElement("div");
    wrapper.classList.add("cdk-overlay-container");
    const host = document.createElement("section");
    host.appendChild(wrapper);
    document.body.appendChild(host);

    const container = overlayContainer();

    expect(container).not.toBe(wrapper);
    expect(container.parentElement).toBe(document.body);
  });
});

describe("ConnectedOverlay focus across a hide/re-show", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("gives focus back to the element that had it when the same overlay re-attaches", async () => {
    const { act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { Suspense } = await import("react");
    const { ConnectedOverlay } = await import("./overlay");

    let suspend = false;
    let release: () => void = () => {};
    const pending = new Promise<void>((resolve) => (release = resolve));
    function MaybeSuspend(): null {
      if (suspend) {
        throw pending;
      }
      return null;
    }

    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    const mount = document.createElement("div");
    document.body.appendChild(mount);
    const root = createRoot(mount);
    const ui = () => (
      <Suspense fallback={null}>
        <ConnectedOverlay
          origin={anchor}
          positions={[{ originX: "start", originY: "bottom", overlayX: "start", overlayY: "top" }]}
        >
          <button data-testid="item">Item</button>
        </ConnectedOverlay>
        <MaybeSuspend />
      </Suspense>
    );

    await act(async () => root.render(ui()));
    const item = document.querySelector<HTMLButtonElement>("[data-testid=item]")!;
    item.focus();
    expect(document.activeElement).toBe(item);

    // Suspending hides the already-shown subtree (layout effects clean up: the host detaches).
    // Browsers blur a focused node when it leaves the document; jsdom does not, so spy on the
    // restoring focus() call instead of reading activeElement alone.
    suspend = true;
    await act(async () => root.render(ui()));
    expect(item.isConnected).toBe(false);
    const focus = jest.spyOn(item, "focus");
    item.blur();
    // Re-showing re-runs the attach effect on the same host.
    suspend = false;
    await act(async () => {
      release();
      await pending;
    });

    expect(document.querySelector("[data-testid=item]")).toBe(item);
    expect(item.isConnected).toBe(true);
    expect(focus).toHaveBeenCalled();
    expect(document.activeElement).toBe(item);
    await act(async () => root.unmount());
  });
});
