import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const markdown = await readFile(path.join(process.cwd(), "CHANGELOG.md"), "utf8").catch(() => "");
  return new NextResponse(markdown, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
