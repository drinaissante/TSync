import { readFile } from "node:fs/promises";
import path from "node:path";
import { APP_VERSION } from "@/lib/types";

export const metadata = { title: "Changelog" };

type Block = { kind: "h2" | "h3" | "p" | "li"; text: string };

function parse(markdown: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of markdown.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim() || line.startsWith("# ")) continue;
    if (line.startsWith("## ")) blocks.push({ kind: "h2", text: line.slice(3) });
    else if (line.startsWith("### ")) blocks.push({ kind: "h3", text: line.slice(4) });
    else if (line.startsWith("- ")) blocks.push({ kind: "li", text: line.slice(2) });
    else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}

export default async function ChangelogPage() {
  const markdown = await readFile(path.join(process.cwd(), "CHANGELOG.md"), "utf8").catch(() => "");
  const blocks = parse(markdown);

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header>
        <h1 className="text-3xl font-medium">Changelog</h1>
        <p className="mt-1 text-sm text-muted">Current version <span className="font-mono">v{APP_VERSION}</span></p>
      </header>
      {blocks.length === 0 ? (
        <p className="text-sm text-muted">No changelog entries found.</p>
      ) : (
        <article className="grid gap-2">
          {blocks.map((b, i) => {
            if (b.kind === "h2") return <h2 key={i} className="mt-5 border-t border-border pt-4 font-serif text-xl font-medium">{b.text}</h2>;
            if (b.kind === "h3") return <h3 key={i} className="mt-2 text-sm font-medium text-muted">{b.text}</h3>;
            if (b.kind === "li") return <p key={i} className="flex gap-2.5 text-sm"><span className="mt-2 size-1 shrink-0 rounded-full bg-muted" /><span>{b.text}</span></p>;
            return <p key={i} className="text-sm leading-relaxed text-muted">{b.text}</p>;
          })}
        </article>
      )}
    </div>
  );
}
