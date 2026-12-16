/** Client-side checks run before any upload. The bucket and RLS enforce the same limits. */
export const PAPER_MAX_BYTES = 20 * 1024 * 1024;

export const PAPER_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

const ALLOWED_LINK_HOSTS = [
  "docs.google.com",
  "drive.google.com",
  "onedrive.live.com",
  "1drv.ms",
  "sharepoint.com",
  "office.com",
  "word.officeapps.live.com",
];

export function validatePaperFile(file: File): string | null {
  if (!PAPER_TYPES[file.type]) return "Upload a PDF or DOCX file.";
  if (file.size > PAPER_MAX_BYTES) return "Files must be 20 MB or smaller.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

/** External links must be https and point to a known document host. */
export function validatePaperLink(raw: string): { url: string } | { error: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: "Enter a valid link." };
  }
  if (url.protocol !== "https:") return { error: "Links must start with https://." };
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_LINK_HOSTS.some((h) => host === h || host.endsWith("." + h))) {
    return { error: "Use a Google Docs, Google Drive, OneDrive or Word Online link." };
  }
  return { url: url.toString() };
}
