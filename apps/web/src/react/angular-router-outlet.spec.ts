import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { act, createElement } from "react";

import { REACT_PAGE, ReactRouteHostComponent } from "@bitwarden/angular/react-bridge";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { useIsActive } from "@bitwarden/react-core";

import { AngularRouterOutlet } from "./angular-router-outlet";

@Component({
  selector: "app-first-child",
  template: `<span data-testid="child">first child</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FirstChildComponent {}

@Component({
  selector: "app-second-child",
  template: `<span data-testid="child">second child</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SecondChildComponent {}

function ShellPage() {
  const firstActive = useIsActive(["/shell", "first"]);
  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "active" }, String(firstActive)),
    createElement(AngularRouterOutlet),
  );
}

const settle = async (harness: RouterTestingHarness) => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  harness.detectChanges();
};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("AngularRouterOutlet", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: I18nService, useValue: { t: (k: string) => k } },
        provideRouter([
          {
            path: "shell",
            component: ReactRouteHostComponent,
            data: { [REACT_PAGE]: ShellPage },
            children: [
              { path: "first", component: FirstChildComponent },
              { path: "second", component: SecondChildComponent },
            ],
          },
        ]),
      ],
    });
  });

  it("renders the React page's Angular child routes and tracks the active link", async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/shell/first");
    await settle(harness);
    const root = harness.routeNativeElement!;
    expect(root.querySelector("[data-testid=child]")?.textContent).toBe("first child");
    expect(root.querySelector("[data-testid=active]")?.textContent).toBe("true");

    await act(async () => {
      await TestBed.inject(Router).navigateByUrl("/shell/second");
    });
    await settle(harness);
    expect(root.querySelector("[data-testid=child]")?.textContent).toBe("second child");
    expect(root.querySelector("[data-testid=active]")?.textContent).toBe("false");
  });
});
