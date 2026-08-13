import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

/**
 * Proves the jsdom test project is wired correctly: React 19 rendering,
 * Testing Library queries, and the jest-dom matchers from the setup file.
 * Real component tests replace this as UI lands.
 */
describe("ui test harness", () => {
  it("renders a component and applies jest-dom matchers", () => {
    render(
      <main>
        <h1>Prints and Papers</h1>
      </main>,
    );

    expect(
      screen.getByRole("heading", { name: "Prints and Papers" }),
    ).toBeInTheDocument();
  });
});
