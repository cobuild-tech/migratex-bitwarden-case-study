import { act, render, screen } from "@testing-library/react";
import { Component, ReactNode } from "react";
import { BehaviorSubject, Observable, Subject } from "rxjs";

import { useObservable } from "./use-observable";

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
