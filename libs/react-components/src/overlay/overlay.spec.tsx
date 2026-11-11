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
