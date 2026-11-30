import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from "react-router-dom";

import {
  useIsActive,
  useNavigate,
  useParams,
  useQueryParams,
  useRouteData,
  useRouteHref,
} from "./navigation";
import { ReactRouterNavigationProvider } from "./react-router-navigation";

function Host() {
  return (
    <ReactRouterNavigationProvider>
      <Outlet />
    </ReactRouterNavigationProvider>
  );
}

function Page() {
  const navigate = useNavigate();
  const params = useParams();
  const query = useQueryParams();
  const data = useRouteData();
  const href = useRouteHref();
  const vaultActive = useIsActive("/vault");
  const vaultExact = useIsActive("/vault", false, true);
  const location = useLocation();

  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="values">
        {params.id}|{query.keep}|{String(data.parent)}|{String(data.child)}
      </p>
      <a href={href(["/vault", params.id ?? ""], "preserve")}>current</a>
      <a href={href([], "merge", { tab: "three", keep: null })}>merged</a>
      <p data-testid="active">{`${vaultActive}|${vaultExact}`}</p>
      <button
        onClick={() =>
          void navigate([], {
            relative: true,
            queryParams: { tab: "two" },
            queryParamsHandling: "merge",
          })
        }
      >
        merge
      </button>
      <button onClick={() => void navigate(["../two"], { relative: true })}>relative</button>
    </>
  );
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <Host />,
        handle: { data: { parent: true } },
        children: [
          {
            path: "vault",
            element: <Outlet />,
            children: [
              {
                path: ":id",
                element: <Page />,
                handle: { data: { child: "vault" } },
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: ["/vault/one?keep=1"] },
  );
  render(<RouterProvider router={router} />);
}

function TitlePage() {
  const data = useRouteData();
  return <p data-testid="title">{`${String(data.pageTitle)}|${String(data.value)}`}</p>;
}

describe("ReactRouterNavigationProvider", () => {
  it("merges resolver results into route data, as Angular does", async () => {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: <Host />,
          children: [
            {
              path: "trial",
              element: <TitlePage />,
              loader: () => ({ pageTitle: "Resolved title", value: "page loader" }),
              handle: { data: { pageIcon: "icon" }, resolvers: { pageTitle: "titleResolver" } },
            },
          ],
        },
      ],
      { initialEntries: ["/trial"] },
    );
    render(<RouterProvider router={router} />);

    // Only the resolver keys join the data; other loader output stays out.
    await waitFor(() =>
      expect(screen.getByTestId("title")).toHaveTextContent("Resolved title|undefined"),
    );
  });

  it("adapts params, plain query params, route data, hrefs and active matching", async () => {
    setup();

    await waitFor(() => expect(screen.getByTestId("values")).toHaveTextContent("one|1|true|vault"));
    expect(screen.getByRole("link", { name: "current" })).toHaveAttribute(
      "href",
      "#/vault/one?keep=1",
    );
    // A routerLink with [queryParams] and queryParamsHandling="merge": null removes a key.
    expect(screen.getByRole("link", { name: "merged" })).toHaveAttribute(
      "href",
      "#/vault/one?tab=three",
    );
    expect(screen.getByTestId("active")).toHaveTextContent("true|false");
  });

  it("merges query params and resolves relative commands against the current URL", async () => {
    setup();
    await waitFor(() => expect(screen.getByTestId("values")).toHaveTextContent("one|1"));

    fireEvent.click(screen.getByRole("button", { name: "merge" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/vault/one?keep=1&tab=two"),
    );

    fireEvent.click(screen.getByRole("button", { name: "relative" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/vault/two"));
    expect(screen.getByTestId("values")).toHaveTextContent("two||true|vault");
  });
});
