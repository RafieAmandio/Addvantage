import { describe, expect, it } from "vitest";
import { batchPaidEmail, batchSeatEmail, firstName, liveLine } from "../templates/batch-waitlist.js";

describe("batch emails", () => {
  it("uses a real first name and never prints anything else an applicant typed", () => {
    expect(firstName("ada lovelace")).toBe("Ada");
    expect(firstName("Nur'aini")).toBe("Nur'aini");
    for (const bad of ["<b>x", "http://evil.co hi", "x1", "", null]) expect(firstName(bad)).toBe("");
    const m = batchSeatEmail({ token: "t", payBy: new Date(0), name: '<img src=x> "evil"', seatNo: 3 });
    expect(m.subject).toBe("You made it. One of 50");
    expect(m.html).not.toContain("evil");
    expect(m.html).toMatch(/>3<\/div>.*of 50/s);
    expect(m.chat.text).not.toContain("evil");
  });

  it("only mentions numbers that are real and worth saying", () => {
    expect(liveLine({ left: 0, inLine: 9 })).toBe("9 people are in line for a seat right now.");
    expect(liveLine({ left: 1, inLine: 0 })).toBe("Only 1 of 50 seats left.");
    expect(liveLine({ left: 45, inLine: 0 })).toBe("");
  });

  it("sends Telegram only what Telegram can read, and the BingX race only while there are places", () => {
    const seat = batchSeatEmail({ token: "t", payBy: new Date(0), name: "Ada", seatNo: 3, raceLeft: 2 });
    for (const m of [seat, batchPaidEmail({ name: "Ada", seatNo: 3, payToken: "t", raceLeft: 1 })]) {
      expect(m.chat.text.replace(/<\/?b>/g, "")).not.toMatch(/<|&(?!lt;|gt;|amp;|quot;)/);
      expect(m.chat.text.length).toBeLessThan(1024);
      expect(m.chat.text).toContain("The first 10 get $100");
      expect(m.chat.button?.url).toContain("/pay/t");
    }
    expect(batchSeatEmail({ token: "t", payBy: new Date(0), name: "Ada", raceLeft: 0 }).html).not.toContain("BingX");
    expect(batchPaidEmail({ name: "Ada", payToken: "t", bingxUid: "1", raceLeft: 1 }).html).not.toContain("BingX");
  });
});
