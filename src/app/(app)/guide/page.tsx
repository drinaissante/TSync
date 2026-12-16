import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { ROLE_LABEL, type Role } from "@/lib/types";

export const metadata = { title: "Thesis guide" };

const GUIDE: Record<Role, { title: string; steps: string[] }> = {
  adviser: {
    title: "For advisers and co-advisers",
    steps: [
      "Create a group by approving a request in Requests, or by inviting students from a group channel.",
      "Share the invite link (Invite link panel in a channel). Links expire after 7 days and use a max-uses limit you set.",
      "Review the pinned paper, then open it so the view receipt is recorded. Status shows Unreviewed or Viewed.",
      "Set your weekly availability and scan your timetable on Schedule. Busy time blocks bookings automatically.",
      "Use the Dashboard to see active groups, consultations this week, and the updated-papers queue.",
      "Switch Accepting requests off on the Dashboard if you're not taking new groups.",
    ],
  },
  co_adviser: {
    title: "For co-advisers",
    steps: [
      "You have the same channel, paper review, scheduling and dashboard tools as an adviser for your assigned groups.",
      "Join a group through an invite link from the group's adviser.",
      "Review papers and open them to record your view.",
    ],
  },
  consultant: {
    title: "For consultants",
    steps: [
      "Ask a group's adviser for the group code, then request the group from Requests.",
      "Once accepted, you can read the group channel and papers, but you can't upload or change them.",
      "Set your availability and timetable on Schedule so students can book you.",
      "Accept or decline consultation requests from groups that invite you.",
    ],
  },
  advisee: {
    title: "For students",
    steps: [
      "Open the invite link from your adviser. Sign up or sign in, and you'll land in your group channel.",
      "Check your role badge on Profile: Leader or Member.",
      "Leaders can publish paper versions and invite members. Members can also publish versions and submit for review.",
      "Book a consultation from Bookings. Pick a host from your team, a free slot, and a face-to-face room or an online meeting.",
      "Use the notes area on each consultation to record agendas and outcomes.",
    ],
  },
};

export default async function GuidePage() {
  await connection();
  const me = await getCurrentUser();
  const role: Role = me?.role ?? "advisee";
  const guide = GUIDE[role];

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header>
        <p className="text-xs uppercase tracking-wide text-muted">Thesis guide</p>
        <h1 className="text-2xl font-semibold tracking-tight">{guide.title}</h1>
        <p className="text-sm text-muted">Showing the guide for {ROLE_LABEL[role]} accounts.</p>
      </header>
      <ol className="grid gap-3">
        {guide.steps.map((s, i) => (
          <li key={i} className="flex gap-3 rounded-xl border border-border bg-surface p-4 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-fg">
              {i + 1}
            </span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
