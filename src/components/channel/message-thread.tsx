"use client";

import { memo, useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuMessageSquare as MessageSquare, LuSend as Send } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { postMessageAction } from "@/app/(app)/groups/[id]/actions";
import { LocalTime } from "@/components/ui/local-time";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type ChannelMessage = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
};

type Props = { groupId: string; viewerId: string; initialMessages: ChannelMessage[] };

const messagesKey = (groupId: string) => ["messages", groupId] as const;

export const MessageThread = memo(function MessageThread({ groupId, viewerId, initialMessages }: Props) {
  const { data: messages = [], isPending } = useQuery({
    queryKey: messagesKey(groupId),
    initialData: initialMessages,
    // Cached per tab. Refreshes only when the user sends a message or reloads the page.
    staleTime: 3 * 60 * 1000,
    queryFn: async (): Promise<ChannelMessage[]> => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("messages")
        .select("id, body, created_at, author_id, profiles(full_name)")
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? [])
        .map((m: { id: string; body: string; created_at: string; author_id: string; profiles: unknown }) => ({
          id: m.id,
          body: m.body,
          createdAt: m.created_at,
          authorId: m.author_id,
          authorName: (m.profiles as unknown as { full_name: string } | null)?.full_name ?? "Member",
        }))
        .reverse();
    },
  });

  return (
    <section aria-label="Channel conversation" className="flex min-h-96 flex-col rounded-xl border border-border bg-surface">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm font-semibold">
        <MessageSquare className="size-4" /> Conversation
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[60vh]">
        {isPending && <div className="skeleton h-12 w-2/3" />}
        {!isPending && messages.length === 0 && (
          <div className="grid place-items-center gap-2 py-10 text-center text-sm text-muted">
            <MessageSquare className="size-8" />
            <p>No messages yet. Start the conversation with your group.</p>
          </div>
        )}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} mine={m.authorId === viewerId} />
        ))}
      </div>
      <Composer groupId={groupId} />
    </section>
  );
});

const MessageBubble = memo(function MessageBubble({ message, mine }: { message: ChannelMessage; mine: boolean }) {
  return (
    <article className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
      <p className="text-[11px] text-muted">
        {mine ? "You" : message.authorName} · <LocalTime value={message.createdAt} options={STAMP} />
      </p>
      <p className={`max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-2xl px-3 py-2 text-sm ${mine ? "bg-accent text-accent-fg" : "bg-surface-2"}`}>
        {message.body}
      </p>
    </article>
  );
});

/** Leaf component: keystrokes stay here and never re-render the thread. */
const Composer = memo(function Composer({ groupId }: { groupId: string }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const qc = useQueryClient();

  const send = useCallback(async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const res = await postMessageAction(groupId, body);
    setSending(false);
    if (!res.ok) return toast.error(res.error);
    setText("");
    qc.invalidateQueries({ queryKey: messagesKey(groupId) });
  }, [groupId, qc, sending, text]);

  return (
    <form
      className="flex items-end gap-2 border-t border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="sr-only" htmlFor="channel-message">Message</label>
      <textarea
        id="channel-message"
        value={text}
        maxLength={2000}
        rows={1}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        placeholder="Message your group…"
        className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border border-border bg-bg p-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
      />
      <button
        type="submit"
        disabled={sending || !text.trim()}
        aria-label="Send message"
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg disabled:opacity-50"
      >
        {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </button>
    </form>
  );
});
