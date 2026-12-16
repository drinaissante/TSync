export type ConsultationItem = {
  id: string;
  startsAt: string;
  durationMin: number;
  mode: "face_to_face" | "online";
  room: string | null;
  meetingLink: string | null;
  linkSource: "pasted" | "internal" | null;
  joinCode: string | null;
  status: "booked" | "cancelled";
  hostId: string;
  hostName: string;
  requesterId: string;
  groupName: string;
};

export type GroupOption = { id: string; name: string };
