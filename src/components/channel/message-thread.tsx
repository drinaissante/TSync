"use client";

import { Fragment, memo, useCallback, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuSend as Send } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { queryKeys } from "@/lib/query/keys";
import { LocalTime } from "@/components/ui/local-time";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type ChannelMessage = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  pending?: boolean;
};

type Props = {
  groupId: string;
  viewerId: string;
  viewerName: string;
  messages: ChannelMessage[];
  isPending?: boolean;
  unreadSince?: string | null;
  showUnreadDivider?: boolean;
};

function mergeMessage(list: ChannelMessage[], message: ChannelMessage) {
  const idx = list.findIndex((m) => m.id === message.id);
  const next = idx === -1 ? [...list, message] : list.map((m) => (m.id === message.id ? message : m));
  return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const MessageThread = memo(function MessageThread({
  groupId,
  viewerId,
  viewerName,
  messages,
  isPending,
  unreadSince = null,
  showUnreadDivider = false,
}: Props) {
  let dividerIndex = -1;
  if (showUnreadDivider && !isPending && messages.length > 0) {
    dividerIndex = unreadSince ? messages.findIndex((m) => m.createdAt > unreadSince) : 0;
  }

  return (
    <section aria-label="Channel conversation" className="flex min-h-[24rem] flex-col rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3 text-sm font-medium">Conversation</header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[60vh]">
        {isPending && <div className="skeleton h-12 w-2/3" />}
        {!isPending && messages.length === 0 && (
          <div className="grid place-items-center gap-2 py-10 text-center text-sm text-muted">
            <p>No messages yet. Start the conversation with your group.</p>
          </div>
        )}
        {messages.map((m, i) => (
          <Fragment key={m.id}>
            {i === dividerIndex && (
              <div role="separator" aria-label="New messages" className="flex items-center gap-2 py-1 text-[11px] font-medium text-accent">
                <span className="h-px flex-1 bg-accent/30" aria-hidden="true" />
                New messages
                <span className="h-px flex-1 bg-accent/30" aria-hidden="true" />
              </div>
            )}
            <MessageBubble message={m} mine={m.authorId === viewerId} />
          </Fragment>
        ))}
      </div>
      <Composer groupId={groupId} viewerId={viewerId} viewerName={viewerName} />
    </section>
  );
});

const MessageBubble = memo(function MessageBubble({ message, mine }: { message: ChannelMessage; mine: boolean }) {
  return (
    <article className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
      <p className="text-[11px] text-muted">
        {mine ? "You" : message.authorName} · <LocalTime value={message.createdAt} options={STAMP} />
      </p>
      <p
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
          mine ? "bg-accent text-accent-fg" : "bg-surface-2"
        } ${message.pending ? "opacity-60" : ""}`}
      >
        {message.body}
      </p>
    </article>
  );
});

/** Leaf composer: keystrokes stay here, mutations patch the messages cache optimistically. */
const Composer = memo(function Composer({ groupId, viewerId, viewerName }: { groupId: string; viewerId: string; viewerName: string }) {
  const [text, setText] = useState("");
  const qc = useQueryClient();
  const inputRef = useRef(text);
  inputRef.current = text;

  const mutation = useMutation({
    mutationFn: async ({ body }: { body: string; tempId: string }) => {
      const { data, error } = await createClient()
        .from("messages")
        .insert({ group_id: groupId, author_id: viewerId, body })
        .select("id, body, created_at, author_id")
        .single();
      if (error) throw error;
      return data as { id: string; body: string; created_at: string; author_id: string };
    },
    onMutate: async ({ body, tempId }) => {
      const key = queryKeys.messages(groupId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ChannelMessage[]>(key);
      const optimistic: ChannelMessage = {
        id: tempId,
        body,
        createdAt: new Date().toISOString(),
        authorId: viewerId,
        authorName: viewerName,
        pending: true,
      };
      qc.setQueryData<ChannelMessage[]>(key, (old = []) => mergeMessage(old, optimistic));
      setText("");
      return { previous, key, tempId };
    },
    onError: (error, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
      setText(inputRef.current || _vars.body);
      toast.error(error instanceof Error ? error.message : "Message could not be sent.");
    },
    onSuccess: (row, { tempId }) => {
      const key = queryKeys.messages(groupId);
      const confirmed: ChannelMessage = {
        id: row.id,
        body: row.body,
        createdAt: row.created_at,
        authorId: row.author_id,
        authorName: viewerName,
      };
      qc.setQueryData<ChannelMessage[]>(key, (old = []) => {
        const withoutTemp = old.filter((m) => m.id !== tempId);
        return mergeMessage(withoutTemp, confirmed);
      });
    },
    onSettled: () => {
      // Cache is already patched from the server row; realtime keeps it in sync for other clients.
    },
  });

  const send = useCallback(() => {
    const body = text.trim();
    if (!body || mutation.isPending) return;
    mutation.mutate({ body, tempId: `temp-${crypto.randomUUID()}` });
  }, [mutation, text]);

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
        className="max-h-32 min-h-11 sm:min-h-10 flex-1 resize-none rounded-lg border border-border bg-bg p-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
      />
      <button
        type="submit"
        disabled={mutation.isPending || !text.trim()}
        aria-label="Send message"
        className="grid size-11 sm:size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg disabled:opacity-50"
      >
        {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </button>
    </form>
  );
});
