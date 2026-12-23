/** Central query keys. Every query and realtime patch refers to these. */
export const queryKeys = {
  channels: ["channels"] as const,
  channel: (channelId: string) => ["channel", channelId] as const,
  paper: (channelId: string) => ["paper", channelId] as const,
  messages: (channelId: string) => ["messages", channelId] as const,

  requests: (profileId: string, scope: "inbox" | "sent" = "inbox") => ["requests", profileId, scope] as const,
  facultyRequests: (profileId: string) => ["faculty-requests", profileId] as const,
  facultyCapabilities: (profileId: string) => ["faculty-capabilities", profileId] as const,
  adminFacultyRequests: ["admin-faculty-requests"] as const,
  invites: (profileId: string) => ["invites", profileId] as const,
  bookings: (profileId: string) => ["bookings", profileId] as const,
  booking: (id: string) => ["booking", id] as const,
  join: (code: string) => ["join", code] as const,
  schedule: (profileId: string) => ["schedule", profileId] as const,
  profile: (profileId: string) => ["profile", profileId] as const,
  profileBasics: (profileId: string) => ["profile-basics", profileId] as const,
  users: (search: string) => ["users", search] as const,
  dashboard: (profileId: string) => ["dashboard", profileId] as const,

  directory: (groupId: string) => ["directory", groupId] as const,
  slots: (hostId: string, duration: number) => ["slots", hostId, duration] as const,
  notes: (consultationId: string) => ["notes", consultationId] as const,
  changelog: ["changelog"] as const,
};
