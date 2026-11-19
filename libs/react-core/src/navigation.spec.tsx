import { act, fireEvent, render, screen } from "@testing-library/react";
import { BehaviorSubject, map } from "rxjs";

import {
  Navigation,
  NavigationProvider,
  NavigationCommands,
  RouteParams,
  useActiveFlags,
  useIsActive,
  useNavigate,
  useParams,
  useQueryParams,
} from "./navigation";

function Page() {
  const params = useParams();
  const queryParams = useQueryParams();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="id">{params.id}</p>
      <p data-testid="tab">{queryParams.tab}</p>
      <button onClick={() => navigate(["../list"], { relative: true })}>back</button>
    </>
  );
}

describe("navigation hooks", () => {
  let params$: BehaviorSubject<RouteParams>;
  let queryParams$: BehaviorSubject<RouteParams>;
  let navigation: Navigation;

  beforeEach(() => {
    params$ = new BehaviorSubject<RouteParams>({ id: "1" });
    queryParams$ = new BehaviorSubject<RouteParams>({ tab: "members" });
    navigation = { params$, queryParams$, navigate: jest.fn().mockResolvedValue(true) };
    render(
      <NavigationProvider navigation={navigation}>
        <Page />
      </NavigationProvider>,
    );
  });

  it("reads the current route and query params", () => {
    expect(screen.getByTestId("id")).toHaveTextContent("1");
    expect(screen.getByTestId("tab")).toHaveTextContent("members");
  });

  it("follows param changes while the page stays mounted", () => {
    act(() => params$.next({ id: "2" }));

    expect(screen.getByTestId("id")).toHaveTextContent("2");
  });

  it("navigates through the host", () => {
    fireEvent.click(screen.getByText("back"));

    expect(navigation.navigate).toHaveBeenCalledWith(["../list"], { relative: true });
  });

  it("returns the same navigate function across renders", () => {
    const seen = new Set<unknown>();
    function Spy(): null {
      seen.add(useNavigate());
      return null;
    }
    const { rerender } = render(
      <NavigationProvider navigation={navigation}>
        <Spy />
      </NavigationProvider>,
    );

    rerender(
      <NavigationProvider navigation={navigation}>
        <Spy />
      </NavigationProvider>,
    );

    expect(seen.size).toBe(1);
  });
});

describe("active link hooks", () => {
  const url$ = new BehaviorSubject("/vault/org-a");
  const isActive$ = jest.fn((commands: NavigationCommands, options: { exact?: boolean } = {}) =>
    url$.pipe(
      map((url) => {
        const target = typeof commands === "string" ? commands : commands.join("/");
        return options.exact ? url === target : url.startsWith(target);
      }),
    ),
  );
  const navigation: Navigation = {
    params$: new BehaviorSubject<RouteParams>({}),
    queryParams$: new BehaviorSubject<RouteParams>({}),
    navigate: jest.fn(),
    isActive$,
  };

  function Flags({ list, exact }: { list: string[][]; exact?: boolean }) {
    const flags = useActiveFlags(list, { exact });
    const single = useIsActive(list[0] ?? [], false, exact);
    return (
      <>
        <p data-testid="flags">{flags.join(",")}</p>
        <p data-testid="single">{String(single)}</p>
      </>
    );
  }

  const renderFlags = (list: string[][], exact?: boolean) =>
    render(
      <NavigationProvider navigation={navigation}>
        <Flags list={list} exact={exact} />
      </NavigationProvider>,
    );

  beforeEach(() => {
    url$.next("/vault/org-a");
    isActive$.mockClear();
  });

  it("reports each link, in order, on the subset match by default", () => {
    renderFlags([["/vault"], ["/vault/org-a"], ["/vault/org-b"]]);
    expect(screen.getByTestId("flags")).toHaveTextContent("true,true,false");
    expect(screen.getByTestId("single")).toHaveTextContent("true");
  });

  it("passes exact through and follows navigation", () => {
    renderFlags([["/vault"], ["/vault/org-a"]], true);
    expect(screen.getByTestId("flags")).toHaveTextContent("false,true");
    expect(screen.getByTestId("single")).toHaveTextContent("false");
    act(() => url$.next("/vault"));
    expect(screen.getByTestId("flags")).toHaveTextContent("true,false");
    expect(isActive$).toHaveBeenCalledWith(["/vault"], { exact: true });
  });

  it("reports nothing for an empty list", () => {
    renderFlags([]);
    expect(screen.getByTestId("flags")).toBeEmptyDOMElement();
  });
});
