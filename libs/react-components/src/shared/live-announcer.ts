/**
 * The CDK `LiveAnnouncer.announce`, for React: one shared visually hidden live region on `<body>`,
 * written 100 ms after the call (so screen readers notice the change). While Angular still runs,
 * the CDK's own element is reused, so both frameworks speak through one region.
 */
let liveElement: HTMLElement | null = null;
let previousTimeout: ReturnType<typeof setTimeout> | undefined;
let uniqueId = 0;

function getLiveElement(): HTMLElement {
  if (liveElement?.isConnected) {
    return liveElement;
  }
  const existing = document.getElementsByClassName("cdk-live-announcer-element")[0];
  if (existing instanceof HTMLElement) {
    liveElement = existing;
    return existing;
  }
  const el = document.createElement("div");
  el.classList.add("cdk-live-announcer-element", "cdk-visually-hidden");
  // `.cdk-visually-hidden`, inline, so the region stays hidden where the CDK CSS isn't loaded.
  el.style.cssText =
    "border:0;clip:rect(0 0 0 0);height:1px;margin:-1px;overflow:hidden;padding:0;position:absolute;width:1px;white-space:nowrap;outline:0;left:0";
  el.setAttribute("aria-atomic", "true");
  el.setAttribute("aria-live", "polite");
  el.id = `bit-live-announcer-${uniqueId++}`;
  document.body.appendChild(el);
  liveElement = el;
  return el;
}

/** Lets modal dialogs (`aria-modal`) own the live region, so it isn't hidden from readers. */
function exposeAnnouncerToModals(id: string) {
  const modals = document.querySelectorAll('body > .cdk-overlay-container [aria-modal="true"]');
  modals.forEach((modal) => {
    const ariaOwns = modal.getAttribute("aria-owns");
    if (!ariaOwns) {
      modal.setAttribute("aria-owns", id);
    } else if (ariaOwns.indexOf(id) === -1) {
      modal.setAttribute("aria-owns", `${ariaOwns} ${id}`);
    }
  });
}

export function announce(
  message: string,
  politeness: "off" | "polite" | "assertive" = "polite",
): Promise<void> {
  const el = getLiveElement();
  el.textContent = "";
  clearTimeout(previousTimeout);
  el.setAttribute("aria-live", politeness);
  if (el.id) {
    exposeAnnouncerToModals(el.id);
  }
  return new Promise((resolve) => {
    previousTimeout = setTimeout(() => {
      el.textContent = message;
      resolve();
    }, 100);
  });
}
