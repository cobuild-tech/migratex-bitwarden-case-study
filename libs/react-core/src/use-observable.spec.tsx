import { act, render, screen } from "@testing-library/react";
import { Component, ReactNode, useEffect } from "react";
import { BehaviorSubject, Observable, Subject } from "rxjs";

import { useLayoutObservable, useObservable } from "./use-observable";

function Value({ source$ }: { source$: Observable<string> }) {
  return <p data-testid="value">{useObservable(source$, "initial")}</p>;
}

class Boundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: undefined as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <p data-testid="error">{String(this.state.error)}</p>
    ) : (
      this.props.children
    );
  }
}

describe("useObservable", () => {
  it("renders a synchronous value on the first render", () => {
    const renders: string[] = [];
    function Spy({ source$ }: { source$: Observable<string> }): null {
      const value = useObservable(source$, "initial");
      renders.push(value);
      return null;
    }

    render(<Spy source$={new BehaviorSubject("current")} />);

    expect(renders[0]).toBe("current");
    expect(renders).not.toContain("initial");
  });

  it("falls back to the initial value until the source emits", () => {
    const source$ = new Subject<string>();
    render(<Value source$={source$} />);
    expect(screen.getByTestId("value")).toHaveTextContent("initial");

    act(() => source$.next("emitted"));

    expect(screen.getByTestId("value")).toHaveTextContent("emitted");
  });

  it("re-renders on every new value", () => {
    const source$ = new BehaviorSubject("one");
    render(<Value source$={source$} />);

    act(() => source$.next("two"));

    expect(screen.getByTestId("value")).toHaveTextContent("two");
  });

  it("unsubscribes when the component unmounts", () => {
    const source$ = new BehaviorSubject("one");
    const { unmount } = render(<Value source$={source$} />);
    expect(source$.observed).toBe(true);

    unmount();

    expect(source$.observed).toBe(false);
  });

  it("rethrows errors to the nearest error boundary", () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const source$ = new Subject<string>();
    render(
      <Boundary>
        <Value source$={source$} />
      </Boundary>,
    );

    act(() => source$.error(new Error("boom")));

    expect(screen.getByTestId("error")).toHaveTextContent("boom");
  });
});

describe("useLayoutObservable", () => {
  it("receives a value a child pushes from its mount effect, which useObservable misses", () => {
    const subject = new Subject<string>();
    function Child(): null {
      useEffect(() => subject.next("pushed"), []);
      return null;
    }
    function PassiveLayout() {
      const value = useObservable(subject, "none");
      return (
        <>
          <p data-testid="passive">{value}</p>
          <Child />
        </>
      );
    }
    function EagerLayout() {
      const value = useLayoutObservable(subject, "none");
      return (
        <>
          <p data-testid="eager">{value}</p>
          <Child />
        </>
      );
    }

    render(<PassiveLayout />);
    expect(screen.getByTestId("passive")).toHaveTextContent("none");

    render(<EagerLayout />);
    expect(screen.getByTestId("eager")).toHaveTextContent("pushed");
  });

  it("starts a new source from the initial value", () => {
    const first = new BehaviorSubject("a");
    const second = new Subject<string>();
    function View({ source }: { source: Subject<string> }) {
      return <p data-testid="v">{useLayoutObservable(source, "initial")}</p>;
    }

    const { rerender } = render(<View source={first} />);
    expect(screen.getByTestId("v")).toHaveTextContent("a");
    rerender(<View source={second} />);
    expect(screen.getByTestId("v")).toHaveTextContent("initial");
    act(() => second.next("b"));
    expect(screen.getByTestId("v")).toHaveTextContent("b");
  });
});
