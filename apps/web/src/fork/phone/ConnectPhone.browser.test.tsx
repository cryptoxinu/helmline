import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import type { PairingCode, PhonePairing } from "../adapters/phonePairing";
import { ConnectPhoneRow } from "./ConnectPhone";

/** Far from now in either direction, so that no run of these tests is near it. */
const ENDS = Date.parse("2096-01-01T00:00:00Z");
const PHONE = { id: "new", device: "key", name: "My phone", isConnected: true, lastSeen: 0 };

const row = (changes: Partial<PhonePairing>) => (
  <div style={{ width: 640 }}>
    <ConnectPhoneRow
      pairing={{
        wayIn: "tailscale",
        isLooking: false,
        phones: [],
        openCodes: new Set(),
        makeCode: async () => ({ id: "code", link: "helmline://pair", endsAt: ENDS }),
        ...changes,
      }}
    />
  </div>
);
const connect = () =>
  userEvent.click(page.getByRole("button", { name: /^Connect (iPhone|another phone)$/ }));

it("shows a code with the way to its scanner, and says when the phone is in", async () => {
  const makeCode = async () => ({ id: "code", link: "helmline://pair", endsAt: ENDS });
  await using screen = await render(row({ makeCode }));
  await connect();
  await expect.element(page.getByRole("img", { name: "Pairing code" })).toBeInTheDocument();
  await expect.element(page.getByText(/Turn on Tailscale on the iPhone/)).toBeVisible();
  await screen.rerender(row({ makeCode, phones: [PHONE], openCodes: new Set(["code"]) }));
  await expect.element(page.getByText("My phone is connected")).not.toBeInTheDocument();
  await screen.rerender(row({ makeCode, phones: [PHONE] }));
  await expect.element(page.getByText("My phone is connected")).toBeVisible();
});

it("does not take a phone that was there before for the new one", async () => {
  await using _screen = await render(row({ phones: [PHONE] }));
  await expect.element(page.getByText("Connected now")).toBeVisible();
  await connect();
  await expect.element(page.getByRole("img", { name: "Pairing code" })).toBeInTheDocument();
  await expect.element(page.getByText("My phone is connected")).not.toBeInTheDocument();
});

it("offers another code when one has expired or could not be made", async () => {
  const makeCode = vi
    .fn<() => Promise<PairingCode | null>>()
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ id: "code", link: "helmline://pair", endsAt: 0 });
  await using _screen = await render(row({ makeCode }));
  await connect();
  await userEvent.click(page.getByRole("button", { name: "Try again" }));
  await userEvent.click(page.getByRole("button", { name: "Show a new code" }));
  expect(makeCode).toHaveBeenCalledTimes(3);
});

it("shows the code that was asked for last when an earlier one arrives late", async () => {
  const answers: Array<(code: PairingCode) => void> = [];
  const makeCode = () => new Promise<PairingCode>((resolve) => answers.push(resolve));
  await using _screen = await render(row({ makeCode }));
  await connect();
  await userEvent.keyboard("{Escape}");
  await connect();
  answers[1]?.({ id: "code", link: "helmline://second", endsAt: ENDS });
  await expect.element(page.getByRole("img", { name: "Pairing code" })).toBeInTheDocument();
  answers[0]?.({ id: "code", link: "helmline://first", endsAt: 0 });
  await expect.element(page.getByRole("img", { name: "Pairing code" })).toBeInTheDocument();
  await expect.element(page.getByText("This code has expired.")).not.toBeInTheDocument();
});

it("waits until it knows which phones are in already", async () => {
  await using _screen = await render(row({ isLooking: true }));
  await expect.element(page.getByRole("button", { name: "Connect iPhone" })).toBeDisabled();
});

it("shows each phone once, and offers another one", async () => {
  const phones = [
    { ...PHONE, id: "before", isConnected: false },
    PHONE,
    { ...PHONE, id: "old", device: "other", name: "Old phone", isConnected: false },
  ];
  await using _screen = await render(row({ phones }));
  await expect.element(page.getByRole("button", { name: "Connect another phone" })).toBeVisible();
  expect(
    page
      .getByRole("listitem")
      .elements()
      .map((line) => line.textContent),
  ).toEqual(["My phoneConnected now", expect.stringMatching(/^Old phoneLast connected /)]);
});

it("keeps a phone that is connected above the others when it was paired before", async () => {
  const phones = [
    { ...PHONE, isConnected: true, lastSeen: 1 },
    { ...PHONE, id: "other", device: "other", name: "Old phone", isConnected: false, lastSeen: 3 },
    { ...PHONE, id: "before", isConnected: false, lastSeen: 2 },
  ];
  await using _screen = await render(row({ phones }));
  await expect.element(page.getByText("Connected now")).toBeVisible();
  expect(
    page
      .getByRole("listitem")
      .elements()
      .map((line) => line.textContent),
  ).toEqual(["My phoneConnected now", expect.stringMatching(/^Old phoneLast connected /)]);
});
