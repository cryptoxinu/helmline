import { describe, expect, it } from "vite-plus/test";
import { pairingFailure } from "./pairing";

describe("pairingFailure", () => {
  it("says what to check when the Mac gives no answer", () => {
    const reason =
      "Failed to fetch remote environment endpoint https://mac.example.ts.net/ (HttpClientError: Transport error (GET https://mac.example.ts.net/)).";
    expect(pairingFailure(reason)).toMatch(/Tailscale/);
    expect(pairingFailure(reason)).not.toContain("https://");
  });

  it("leaves other reasons, and success, as they are", () => {
    expect(pairingFailure("Pairing URL is invalid.")).toBe("Pairing URL is invalid.");
    expect(pairingFailure(null)).toBeNull();
  });
});
