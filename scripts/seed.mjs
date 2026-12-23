// Demo data for every role. Run with: npm run seed
// Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
// Safe to re-run: existing accounts and rows are reused, not duplicated.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const PASSWORD = process.env.SEED_PASSWORD ?? "Demo-pass-2026";
const DOMAIN = "demo.tsync.test";
const GROUP_NAME = "Demo Thesis Group";
const THESIS_TITLE = "Adaptive Timetabling for Thesis Consultations";

const people = {
  adviser: { name: "Dr. Ana Santos", role: "faculty", capability: "adviser", email: `adviser@${DOMAIN}` },
  coAdviser: { name: "Prof. Ben Cruz", role: "faculty", capability: "co_adviser", email: `co-adviser@${DOMAIN}` },
  consultant: { name: "Engr. Carla Reyes", role: "faculty", capability: "consultant", email: `consultant@${DOMAIN}` },
  leader: { name: "Mia Tan", role: "advisee", email: `leader@${DOMAIN}` },
  member: { name: "Luis Park", role: "advisee", email: `member@${DOMAIN}` },
};

const at = (days, hour, minute = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour, minute, 0, 0);
  return d.toISOString();
};

function fail(step, error) {
  console.error(`✗ ${step}: ${error.message ?? error}`);
  process.exit(1);
}

async function findAuthUserByEmail(email) {
  const normalized = email.toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) fail(`list auth users for ${email}`, error);
    const users = data?.users ?? [];
    const found = users.find((u) => (u.email ?? "").toLowerCase() === normalized);
    if (found) return found;
    if (users.length < perPage) return null;
  }
  return null;
}

async function ensureProfile(id, p) {
  const { error } = await admin
    .from("profiles")
    .upsert({ id, role: p.role, full_name: p.name, email: p.email }, { onConflict: "id" });
  if (error) fail(`profile for ${p.email}`, error);
}

async function ensureUser(p) {
  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("id")
    .eq("email", p.email)
    .maybeSingle();
  if (lookupError) fail(`lookup profile ${p.email}`, lookupError);

  let id = existing?.id ?? null;

  if (!id) {
    const authUser = await findAuthUserByEmail(p.email);
    if (authUser) {
      // Repair an orphaned auth user left by an earlier interrupted seed run.
      id = authUser.id;
      const { data: byId, error: idError } = await admin
        .from("profiles")
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (idError) fail(`lookup profile id for ${p.email}`, idError);
      if (!byId) await ensureProfile(id, p);
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: p.email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: p.name, role: p.role },
      });
      if (error) fail(`create ${p.email}`, error);
      id = data.user.id;
      const { data: createdProfile, error: createdError } = await admin
        .from("profiles")
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (createdError) fail(`lookup created profile ${p.email}`, createdError);
      if (!createdProfile) await ensureProfile(id, p);
    }
  }

  // Keep demo account identity/name deterministic across re-runs.
  const { error: updateError } = await admin
    .from("profiles")
    .update({ role: p.role, full_name: p.name, email: p.email })
    .eq("id", id);
  if (updateError) fail(`update profile ${p.email}`, updateError);

  if (p.capability) {
    const { error: capError } = await admin
      .from("faculty_capabilities")
      .upsert({ profile_id: id, capability: p.capability }, { onConflict: "profile_id,capability" });
    if (capError) fail(`capability for ${p.email}`, capError);
  }
  return id;
}

async function ensureGroup(adviserId, coAdviserId) {
  const { data: existing } = await admin.from("groups").select("id").eq("name", GROUP_NAME).maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await admin
    .from("groups")
    .insert({ name: GROUP_NAME, thesis_title: THESIS_TITLE, adviser_id: adviserId, co_adviser_id: coAdviserId })
    .select("id")
    .single();
  if (error) fail("create group", error);
  return data.id;
}

async function ensurePaper(groupId) {
  const { data, error } = await admin
    .from("papers")
    .upsert({ group_id: groupId }, { onConflict: "group_id" })
    .select("id")
    .single();
  if (error) fail("paper", error);
  return data.id;
}

async function ensureVersions(paperId, leaderId) {
  const { data: existing } = await admin.from("paper_versions").select("id, version_no").eq("paper_id", paperId).order("version_no");
  if (existing?.length) return existing;
  const { data, error } = await admin
    .from("paper_versions")
    .insert([
      {
        paper_id: paperId,
        version_no: 1,
        external_url: "https://docs.google.com/document/d/demo-thesis-v1/edit",
        notes: "Initial draft: literature review and problem statement.",
        uploaded_by: leaderId,
        submitted_at: at(-3, 9),
        created_at: at(-3, 8),
      },
      {
        paper_id: paperId,
        version_no: 2,
        external_url: "https://docs.google.com/document/d/demo-thesis-v2/edit",
        notes: "Revised methodology and added the evaluation plan.",
        uploaded_by: leaderId,
        submitted_at: at(-1, 14),
        created_at: at(-1, 13),
      },
    ])
    .select("id, version_no");
  if (error) fail("versions", error);
  return data;
}

async function ensureMessages(groupId, ids) {
  const { count } = await admin.from("messages").select("id", { count: "exact", head: true }).eq("group_id", groupId);
  if (count) return;
  const { error } = await admin.from("messages").insert([
    { group_id: groupId, author_id: ids.leader, body: "Hi Dr. Santos, uploaded v2 with the revised methodology.", created_at: at(-1, 14, 5) },
    { group_id: groupId, author_id: ids.adviser, body: "Thanks Mia. I'll review it before Thursday's consultation.", created_at: at(-1, 15) },
    { group_id: groupId, author_id: ids.member, body: "I'll update the survey section tonight.", created_at: at(0, 8) },
  ]);
  if (error) fail("messages", error);
}

async function ensureAvailability(ownerId) {
  const { count } = await admin.from("availability_blocks").select("id", { count: "exact", head: true }).eq("owner_id", ownerId);
  if (count) return;
  const rows = [1, 2, 3, 4, 5].map((dow) => ({
    owner_id: ownerId,
    kind: "available",
    source: "manual",
    day_of_week: dow,
    start_time: "09:00",
    end_time: "17:00",
    label: "",
  }));
  rows.push({ owner_id: ownerId, kind: "busy", source: "manual", day_of_week: 3, start_time: "12:00", end_time: "13:00", label: "Lecture" });
  const { error } = await admin.from("availability_blocks").insert(rows);
  if (error) fail("availability", error);
}

async function ensureConsultations(groupId, ids) {
  const { count } = await admin.from("consultations").select("id", { count: "exact", head: true }).eq("group_id", groupId);
  if (count) return;
  const { data, error } = await admin
    .from("consultations")
    .insert([
      {
        group_id: groupId,
        host_id: ids.adviser,
        requester_id: ids.leader,
        starts_at: at(3, 10),
        duration_min: 30,
        mode: "online",
        link_source: "pasted",
        meeting_link: "https://meet.google.com/abc-defg-hij",
      },
      {
        group_id: groupId,
        host_id: ids.adviser,
        requester_id: ids.member,
        starts_at: at(7, 9),
        duration_min: 45,
        mode: "face_to_face",
        room: "Room 302, Engineering Bldg.",
      },
      {
        group_id: groupId,
        host_id: ids.consultant,
        requester_id: ids.leader,
        starts_at: at(5, 14),
        duration_min: 60,
        mode: "online",
        link_source: "internal",
        join_code: randomBytes(9).toString("hex"),
      },
    ])
    .select("id");
  if (error) fail("consultations", error);
  const { error: noteErr } = await admin.from("consultation_notes").insert([
    { consultation_id: data[0].id, author_id: ids.leader, body: "Agenda: methodology changes and the evaluation plan." },
    { consultation_id: data[0].id, author_id: ids.adviser, body: "Good. Bring the sample size calculation next time." },
  ]);
  if (noteErr) fail("consultation notes", noteErr);
}

async function main() {
  console.log("Seeding demo data…");
  const ids = {};
  for (const [key, p] of Object.entries(people)) ids[key] = await ensureUser(p);

  const groupId = await ensureGroup(ids.adviser, ids.coAdviser);
  await admin.from("group_members").upsert(
    [
      { group_id: groupId, profile_id: ids.leader, sub_role: "leader" },
      { group_id: groupId, profile_id: ids.member, sub_role: "member" },
    ],
    { onConflict: "group_id,profile_id" },
  );
  await admin.from("group_consultants").upsert(
    { group_id: groupId, consultant_id: ids.consultant, status: "accepted", requested_by: "group" },
    { onConflict: "group_id,consultant_id" },
  );

  const paperId = await ensurePaper(groupId);
  const versions = await ensureVersions(paperId, ids.leader);
  const v1 = versions.find((v) => v.version_no === 1);
  if (v1) {
    await admin
      .from("paper_views")
      .upsert({ version_id: v1.id, viewer_id: ids.adviser, viewed_at: at(-2, 10) }, { onConflict: "version_id,viewer_id" });
  }

  await ensureMessages(groupId, ids);
  await ensureAvailability(ids.adviser);
  await ensureAvailability(ids.consultant);
  await ensureConsultations(groupId, ids);

  console.log("\n✓ Demo data ready. Sign in with these accounts (confirmed, no email needed):\n");
  for (const p of Object.values(people)) console.log(`  ${p.role.padEnd(8)} ${(p.capability ?? "-").padEnd(10)} ${p.email}`);
  console.log(`\n  Password for all: ${PASSWORD}`);
  console.log(`  Group: ${GROUP_NAME}\n`);
}

main().catch((e) => fail("seed", e));
