import { describe, expect, it } from "vitest";
import { batchSeatEmail, firstName, liveLine } from "../templates/batch-waitlist.js";

describe("batch emails", () => {
  it("uses a real first name and never prints anything else an applicant typed", () => {
    expect(firstName("ada lovelace")).toBe("Ada");
    expect(firstName("Nur'aini")).toBe("Nur'aini");
    for (const bad of ["<b>x", "http://evil.co hi", "x1", "", null]) expect(firstName(bad)).toBe("");
    const m = batchSeatEmail({ token: "t", payBy: new Date(0), name: '<img src=x> "evil"', seatNo: 3 });
    expect(m.subject).toBe("You made it. One of 50");
    expect(m.html).not.toContain("evil");
    expect(m.html).toContain("3 of 50");
  });

  it("only mentions numbers that are real and worth saying", () => {
    expect(liveLine({ left: 0, inLine: 9 })).toBe("9 people are in line for a seat right now.");
    expect(liveLine({ left: 1, inLine: 0 })).toBe("Only 1 of 50 seats left.");
    expect(liveLine({ left: 45, inLine: 0 })).toBe("");
  });
});
