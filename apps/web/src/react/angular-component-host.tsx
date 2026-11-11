import {
  ApplicationRef,
  ComponentRef,
  createComponent,
  EnvironmentInjector,
  Injector,
  reflectComponentType,
  Type,
} from "@angular/core";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useService } from "@bitwarden/react-core";

/**
 * Mounts a standalone Angular component inside a React tree, as the reverse of
 * `ReactRouteHost`. The component shares the live Angular injector and runs Angular change
 * detection through `ApplicationRef`. Use it only for a piece whose React port belongs to a later
 * unit, and remove it when that port lands.
 */
export function AngularComponentHost<C>({
  component,
  inputs,
  className,
  elementInjector,
  outputs,
  onComponentRef,
}: {
  component: Type<C>;
  inputs?: Record<string, unknown>;
  /** Handlers for the component's `@Output()`s / `output()`s, keyed by output name. */
  outputs?: Record<string, (value: never) => void>;
  /**
   * Receives the component instance once created and `null` on destroy, as a template
   * `@ViewChild` would, so the React parent can call its public methods.
   */
  onComponentRef?: (instance: C | null) => void;
  className?: string;
  /**
   * Node injector the component is created under, as if declared in that component's template.
   * Without it the component only sees the environment injector.
   */
  elementInjector?: Injector;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const componentRef = useRef<ComponentRef<C> | null>(null);
  const inputsRef = useRef(inputs);
  const outputsRef = useRef(outputs);
  const onComponentRefRef = useRef(onComponentRef);
  const appRef = useService(ApplicationRef);
  const environmentInjector = useService(EnvironmentInjector);

  useLayoutEffect(() => {
    inputsRef.current = inputs;
    outputsRef.current = outputs;
    onComponentRefRef.current = onComponentRef;
  });

  useLayoutEffect(() => {
    const container = hostRef.current;
    if (!container) {
      return;
    }
    // Angular removes its host element on destroy, so it gets a node React never owns, tagged
    // with the component's selector as Angular would render it.
    const selector = reflectComponentType(component)?.selector;
    const host = document.createElement(
      selector && /^[a-z][\w-]*$/.test(selector) ? selector : "div",
    );
    container.appendChild(host);
    const ref = createComponent(component, {
      environmentInjector,
      elementInjector,
      hostElement: host,
    });
    // Required inputs must be set before the first change detection.
    for (const [name, value] of Object.entries(inputsRef.current ?? {})) {
      ref.setInput(name, value);
    }
    // Outputs read the latest handler on each emission, so re-renders need no resubscribe.
    const subscriptions = Object.keys(outputsRef.current ?? {}).map((name) => {
      const emitter = (ref.instance as Record<string, unknown>)[name] as
        { subscribe(next: (value: unknown) => void): { unsubscribe(): void } } | undefined;
      if (typeof emitter?.subscribe !== "function") {
        throw new Error(`AngularComponentHost: "${name}" is not an output`);
      }
      // eslint-disable-next-line no-restricted-syntax -- bridges Angular @Output emitters, torn down on unmount.
      return emitter.subscribe((value) => outputsRef.current?.[name]?.(value as never));
    });
    appRef.attachView(ref.hostView);
    componentRef.current = ref;
    onComponentRefRef.current?.(ref.instance);
    return () => {
      onComponentRefRef.current?.(null);
      subscriptions.forEach((subscription) => subscription.unsubscribe());
      appRef.detachView(ref.hostView);
      ref.destroy();
      host.remove();
      componentRef.current = null;
    };
  }, [appRef, component, environmentInjector, elementInjector]);

  useEffect(() => {
    const ref = componentRef.current;
    if (!ref || !inputs) {
      return;
    }
    for (const [name, value] of Object.entries(inputs)) {
      ref.setInput(name, value);
    }
    ref.changeDetectorRef.detectChanges();
  }, [inputs]);

  return <div ref={hostRef} className={className ?? "tw-contents"} />;
}
