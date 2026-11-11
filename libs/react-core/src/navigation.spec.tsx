import { act, fireEvent, render, screen } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import {
  Navigation,
  NavigationProvider,
  RouteParams,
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
