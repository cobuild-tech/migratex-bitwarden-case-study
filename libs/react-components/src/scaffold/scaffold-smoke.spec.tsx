import { render, screen } from "@testing-library/react";
import { version } from "react";

import { ScaffoldSmoke } from "./scaffold-smoke";

describe("ScaffoldSmoke", () => {
  it("renders the React version", () => {
    render(<ScaffoldSmoke />);

    expect(screen.getByTestId("scaffold-smoke")).toHaveTextContent(`React ${version}`);
  });
});
