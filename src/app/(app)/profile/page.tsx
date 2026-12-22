import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LuShieldCheck as ShieldCheck } from "react-icons/lu";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/types";
import { CardSkeleton } from "@/components/ui/skeletons";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
      <section className="grid content-start gap-4 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-surface-2 font-serif text-lg font-medium">
            {me.fullName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join("")}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-medium">{me.fullName}</h1>
            <p className="truncate text-sm text-muted">{me.email}</p>
          </div>
        </div>
        <Suspense fallback={<div className="skeleton h-6 w-20 rounded-full" aria-hidden="true" />}>
          <RoleBadge profileId={me.id} fallback={ROLE_LABEL[me.role]} />
        </Suspense>
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Account role</dt>
            <dd>{ROLE_LABEL[me.role]}</dd>
          </div>
          {me.isSuperadmin && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Access</dt>
              <dd className="flex items-center gap-1">
                <ShieldCheck className="size-4" /> Superadmin
              </dd>
            </div>
          )}
        </dl>
      </section>

      <div className="grid gap-4">
        <Suspense fallback={<CardSkeleton className="h-64 rounded-xl" />}>
          <ThesisGroups profileId={me.id} />
        </Suspense>
      </div>
    </div>
  );
}

async function RoleBadge({ profileId, fallback }: { profileId: string; fallback: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("group_members")
    .select("sub_role")
    .eq("profile_id", profileId)
    .order("joined_at")
    .limit(1)
    .maybeSingle();
  const badge = data ? (data.sub_role === "leader" ? "Leader" : "Member") : fallback;
  return (
    <span className="inline-flex w-fit items-center gap-2 text-sm font-medium">
      <span className="size-1.5 rounded-full bg-accent" /> {badge}
    </span>
  );
}

async function ThesisGroups({ profileId }: { profileId: string }) {
  const supabase = await createClient();

  const [membershipsRes, staffRes] = await Promise.all([
    supabase
      .from("group_members")
      .select("group_id, sub_role, groups(id, name, thesis_title)")
      .eq("profile_id", profileId),
    supabase.from("groups").select("id, name, thesis_title").or(`adviser_id.eq.${profileId},co_adviser_id.eq.${profileId}`),
  ]);

  const groups = (membershipsRes.data ?? []).map((m) => {
    const g = m.groups as unknown as { id: string; name: string; thesis_title: string } | null;
    return { id: g?.id ?? "", name: g?.name ?? "Group", thesisTitle: g?.thesis_title ?? "", subRole: m.sub_role as string };
  });
  const staffGroups = staffRes.data ?? [];

  const primary = groups[0];
  const { data: teammates } = primary
    ? await supabase.from("group_members").select("sub_role, profiles(full_name)").eq("group_id", primary.id)
    : { data: [] as { sub_role: string; profiles: unknown }[] };

  if (groups.length === 0 && staffGroups.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        You are not in a thesis group yet. Ask your adviser for an invite link.
      </div>
    );
  }

  return (
    <>
      {groups.map((g) => (
        <section key={g.id} className="grid gap-4 rounded-xl border border-border bg-surface p-5">
          <div>
            <p className="text-sm text-muted">Thesis group</p>
            <h2 className="mt-1 text-2xl font-medium">{g.name}</h2>
            <p className="mt-1 text-sm text-muted">{g.thesisTitle || "Thesis title not set yet"}</p>
          </div>
          <h3 className="text-sm font-medium text-muted">Members</h3>
          <ul className="grid gap-2">
            {(teammates ?? []).map((t, i) => {
              const p = t.profiles as unknown as { full_name: string } | null;
              return (
                <li key={i} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{p?.full_name ?? "Member"}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {t.sub_role === "leader" ? "Leader" : "Member"}
                  </span>
                </li>
              );
            })}
          </ul>
          <Link href={`/groups/${g.id}`} className="inline-flex h-10 w-fit items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">
            Open channel
          </Link>
        </section>
      ))}

      {staffGroups.length > 0 && (
        <section className="grid gap-3 rounded-xl border border-border bg-surface p-5">
          <h2 className="text-sm font-medium">Groups you supervise</h2>
          <ul className="grid gap-2">
            {staffGroups.map((g) => (
              <li key={g.id}>
                <Link href={`/groups/${g.id}`} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-surface-2">
                  <span className="truncate">{g.name}</span>
                  <span className="truncate text-xs text-muted">{g.thesis_title || "No title yet"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
