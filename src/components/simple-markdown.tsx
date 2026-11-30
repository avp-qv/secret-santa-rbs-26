import type { ReactNode } from "react";

// A deliberately tiny Markdown subset for admin-written rules and timeline:
// headings (#, ##, ###), bullet lists (- or *), numbered lists (1.), paragraphs
// and **bold**. Everything becomes React elements, so there is no raw HTML and
// nothing to sanitise. Links are not turned into anchors on purpose.

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

type Block =
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "p"; lines: string[] };

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trimEnd();
    const last = blocks.at(-1);
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (line.trim() === "") {
      blocks.push({ kind: "p", lines: [] }); // paragraph break marker, dropped below if empty
    } else if (heading) {
      blocks.push({ kind: "h", level: heading[1].length as 1 | 2 | 3, text: heading[2] });
    } else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const text = (bullet ?? numbered)![1];
      if (last?.kind === kind) last.items.push(text);
      else blocks.push({ kind, items: [text] });
    } else if (last?.kind === "p" && last.lines.length > 0) {
      last.lines.push(line);
    } else {
      blocks.push({ kind: "p", lines: [line] });
    }
  }
  return blocks.filter((b) => b.kind !== "p" || b.lines.length > 0);
}

export function SimpleMarkdown({ source }: { source: string }) {
  return (
    <div className="space-y-3">
      {parseBlocks(source).map((b, i) => {
        if (b.kind === "h") {
          const cls = ["text-xl font-semibold text-pine", "text-lg font-semibold text-pine", "font-semibold"][b.level - 1];
          const Tag = (["h2", "h3", "h4"] as const)[b.level - 1];
          return (
            <Tag key={i} className={cls}>
              {inline(b.text)}
            </Tag>
          );
        }
        if (b.kind === "p") {
          return (
            <p key={i}>
              {b.lines.map((line, j) => (
                <span key={j}>
                  {j > 0 && <br />}
                  {inline(line)}
                </span>
              ))}
            </p>
          );
        }
        const List = b.kind;
        return (
          <List key={i} className={`space-y-1 pl-6 ${b.kind === "ul" ? "list-disc" : "list-decimal"}`}>
            {b.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
