import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders dashboard heading", async () => {
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ status: "ok" })
    })
  );

  render(<App />);
  const heading = await screen.findByText(/Opportunity Scoring Dashboard/i);
  expect(heading).toBeInTheDocument();
});
