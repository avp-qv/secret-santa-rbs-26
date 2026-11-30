import { describe, expect, it } from "vitest";
import { parseBlocks } from "@/components/simple-markdown";
import { parseIstInput, toIstInput } from "@/lib/ist";

describe("IST date inputs", () => {
  it("round-trips and uses +05:30", () => {
    const d = parseIstInput("2026-12-24T17:30")!;
    expect(d.toISOString()).toBe("2026-12-24T12:00:00.000Z");
    expect(toIstInput(d)).toBe("2026-12-24T17:30");
    expect(toIstInput(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01T01:30");
  });
  it("treats empty as unset and rejects nonsense or impossible dates", () => {
    expect(parseIstInput("")).toBeNull();
    expect(toIstInput(null)).toBe("");
    for (const bad of ["2026-12-24", "24/12/2026 17:30", "2026-02-30T10:00", "2026-12-24T25:00"]) {
      expect(() => parseIstInput(bad)).toThrow();
    }
  });
});

describe("simple markdown", () => {
  it("parses headings, lists and paragraphs", () => {
    const blocks = parseBlocks("# Rules\n\n- One\n- Two\n\n1. First\n2) Second\n\nA paragraph\nwith two lines\n\n## Notes");
    expect(blocks).toEqual([
      { kind: "h", level: 1, text: "Rules" },
      { kind: "ul", items: ["One", "Two"] },
      { kind: "ol", items: ["First", "Second"] },
      { kind: "p", lines: ["A paragraph", "with two lines"] },
      { kind: "h", level: 2, text: "Notes" },
    ]);
  });
  it("treats HTML as plain text (rendered escaped by React)", () => {
    expect(parseBlocks("<script>alert(1)</script>")).toEqual([{ kind: "p", lines: ["<script>alert(1)</script>"] }]);
  });
});
