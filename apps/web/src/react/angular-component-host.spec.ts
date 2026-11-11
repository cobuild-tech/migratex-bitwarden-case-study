import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  input,
  OnDestroy,
  output,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";

import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { AngularComponentHost } from "./angular-component-host";

const destroyed = jest.fn();

@Component({
  selector: "app-host-probe",
  template: `<span data-testid="probe">{{ label() }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostProbeComponent implements OnDestroy {
  readonly label = input.required<string>();
  readonly picked = output<string>();
  pick(value: string) {
    this.picked.emit(value);
  }
  ngOnDestroy() {
    destroyed();
  }
}

function renderHost(
  label: string,
  extra: {
    outputs?: Record<string, (value: never) => void>;
    onComponentRef?: (instance: HostProbeComponent | null) => void;
  } = {},
) {
  const locator: ServiceLocator = {
    get: <T>(token: abstract new (...args: never[]) => T) => TestBed.inject(token as never) as T,
    getOptional: () => null,
  };
  const element = (value: string) =>
    createElement(
      ServicesProvider,
      { locator },
      createElement(AngularComponentHost, {
        component: HostProbeComponent,
        inputs: { label: value },
        ...extra,
      }),
    );
  const view = render(element(label));
  return { ...view, rerenderWith: (value: string) => view.rerender(element(value)) };
}

describe("AngularComponentHost", () => {
  beforeEach(() => {
    destroyed.mockClear();
    TestBed.configureTestingModule({});
  });

  // Unmount before TestBed tears down the ApplicationRef.
  afterEach(() => cleanup());

  it("mounts the Angular component with its required inputs", () => {
    const { getByTestId } = renderHost("first");
    TestBed.inject(ApplicationRef).tick();

    expect(getByTestId("probe").textContent).toBe("first");
    expect(TestBed.inject(EnvironmentInjector)).toBeTruthy();
  });

  it("pushes new inputs into the component", () => {
    const { getByTestId, rerenderWith } = renderHost("first");
    rerenderWith("second");

    expect(getByTestId("probe").textContent).toBe("second");
  });

  it("destroys the Angular component on unmount", () => {
    const { unmount } = renderHost("first");
    unmount();

    expect(destroyed).toHaveBeenCalledTimes(1);
  });

  it("forwards outputs and exposes the instance until unmount", () => {
    const picked = jest.fn();
    const refs: (HostProbeComponent | null)[] = [];
    const { unmount } = renderHost("first", {
      outputs: { picked: picked as (value: never) => void },
      onComponentRef: (instance) => refs.push(instance),
    });

    expect(refs[0]).toBeInstanceOf(HostProbeComponent);
    refs[0]!.pick("a");
    expect(picked).toHaveBeenCalledWith("a");

    unmount();
    expect(refs[1]).toBeNull();
  });

  it("rejects an output name that is not an emitter", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      renderHost("first", { outputs: { label: (() => undefined) as (value: never) => void } }),
    ).toThrow('"label" is not an output');
  });
});
