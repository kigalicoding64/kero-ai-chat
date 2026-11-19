import { describe, expect, it } from "vitest";
import { newToken, parseVerifyMessage, verifyLink } from "../src/lib/verify/verify.server";
import { wantsText } from "../src/lib/whatsapp/gateway.server";

describe("click to verify", () => {
  it("recognises VERIFY messages and ignores normal chat", () => {
    expect(parseVerifyMessage("VERIFY KR-AB12CD")).toBe("KR-AB12CD");
    expect(parseVerifyMessage("verify kr-ab12cd")).toBe("KR-AB12CD");
    expect(parseVerifyMessage("Hello, can you verify my account?")).toBeNull();
  });
  it("makes a WhatsApp link to Kero's number", () => {
    const t = newToken();
    expect(t).toMatch(/^KR-[A-Z0-9]{6}$/);
    expect(verifyLink(t)).toBe(`https://wa.me/250794433166?text=VERIFY%20${t}`);
  });
  it("voice notes asking for text get text", () => {
    expect(wantsText("[Voice note] please write it")).toBe(true);
    expect(wantsText("[Voice note] how much is hosting")).toBe(false);
  });
});
