import { useState } from 'react';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import type { Poll } from '@/types/poll';
import { getInitials } from '@/lib/datetime';

interface CommentsSectionProps {
  readonly poll: Poll;
  readonly onAddComment: (author: string, text: string) => void;
  readonly onDeleteComment: (commentId: string) => void;
}

export function CommentsSection({
  poll,
  onAddComment,
  onDeleteComment,
}: CommentsSectionProps) {
  const [author, setAuthor] = useState(poll.organizer || '');
  const [text, setText] = useState('');

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!author.trim() || !text.trim()) return;
    onAddComment(author, text);
    setText('');
  };

  return (
    <section
      data-testid="rallly-comments"
      className="rounded-2xl border border-slate-200/90 bg-white shadow-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-900">Comments</h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
            {poll.comments.length}
          </span>
        </div>
        <span className="text-xs text-slate-400">Notes on availability &amp; trade-offs</span>
      </div>

      <div className="divide-y divide-slate-100">
        {poll.comments.map((comment) => (
          <div key={comment.id} className="group flex items-start gap-3 px-5 py-3.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-100">
              {getInitials(comment.author)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{comment.author}</span>
                <button
                  type="button"
                  onClick={() => onDeleteComment(comment.id)}
                  aria-label={`Delete comment by ${comment.author}`}
                  className="rounded p-1 text-slate-300 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{comment.text}</p>
            </div>
          </div>
        ))}

        {poll.comments.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-slate-400">
            No comments yet. Add timezone preferences or scheduling constraints below.
          </div>
        ) : null}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2.5 border-t border-slate-100 bg-slate-50/50 p-4 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          placeholder="Your name"
          data-testid="rallly-comment-author-input"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none sm:w-44"
        />
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a note about your schedule or timezone constraints..."
          data-testid="rallly-comment-text-input"
          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          data-testid="rallly-comment-submit-btn"
          disabled={!author.trim() || !text.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Post</span>
        </button>
      </form>
    </section>
  );
}
