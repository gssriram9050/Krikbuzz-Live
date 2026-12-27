import { type FormEvent, useEffect, useRef, useState } from "react";
import type { AuthState, ChatMessage } from "../types";

interface ChatPanelProps {
	matchId: string;
	messages: ChatMessage[];
	auth: AuthState | null;
	onRequireAuth: () => void;
	onSent: (msg: ChatMessage) => void;
}

function formatTime(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatPanel({
	matchId,
	messages,
	auth,
	onRequireAuth,
	onSent,
}: ChatPanelProps) {
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [cooldownSec, setCooldownSec] = useState(0);
	const listEndRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
	}, [messages.length]);

	useEffect(() => {
		setError(null);
		setCooldownSec(0);
		setText("");
	}, [auth?.user.id, matchId]);

	useEffect(() => {
		if (cooldownSec <= 0) return;
		const timer = window.setTimeout(() => {
			setCooldownSec((s) => {
				const next = Math.max(0, s - 1);
				if (next === 0) {
					setError((prev) => (prev && /slow down|rate limit/i.test(prev) ? null : prev));
				}
				return next;
			});
		}, 1000);
		return () => window.clearTimeout(timer);
	}, [cooldownSec]);

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (!auth?.token) {
			onRequireAuth();
			return;
		}
		const trimmed = text.trim();
		if (!trimmed) return;

		setSending(true);
		setError(null);
		try {
			const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${auth.token}`,
				},
				body: JSON.stringify({ text: trimmed }),
			});
			const data = (await res.json()) as {
				message?: ChatMessage;
				error?: string;
				reason?: string;
				retry_after?: number;
			};

			if (res.status === 429) {
				const retryAfter =
					data.retry_after ?? Number.parseInt(res.headers.get("Retry-After") ?? "3", 10);
				setCooldownSec(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 3);
				setError(data.error ?? "Rate limit exceeded (max 5 msgs / 10s).");
				return;
			}
			if (res.status === 422) {
				setError(
					`Blocked by moderation${data.reason ? `: ${data.reason}` : ""}. Keep it respectful!`,
				);
				return;
			}
			if (!res.ok || !data.message) {
				setError(data.error ?? `Failed to send (${res.status})`);
				return;
			}

			onSent(data.message);
			setText("");
		} catch {
			setError("Network error sending message.");
		} finally {
			setSending(false);
		}
	};

	return (
		<section
			aria-label="Live fan chat"
			className="flex flex-col rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-sm dark:shadow-lg"
		>
			<div className="flex items-center justify-between border-b border-[var(--kb-border-subtle)] px-4 py-3">
				<h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
					Fan Chat
				</h2>
				<span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
					Moderated • 5/10s
				</span>
			</div>

			<div
				aria-live="polite"
				className="max-h-60 min-h-[160px] flex-1 space-y-2 overflow-y-auto px-4 py-3 sm:max-h-72 sm:min-h-[180px]"
			>
				{messages.length === 0 ? (
					<div className="py-10 text-center">
						<p className="text-xs font-medium text-slate-700 dark:text-slate-300">
							No chat messages yet
						</p>
						<p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
							Start the banter for this match!
						</p>
					</div>
				) : (
					messages.map((msg) => {
						const isMine = auth?.user.id === msg.user_id;
						return (
							<div
								key={msg.id}
								className={`rounded-xl px-3 py-2 text-xs ${
									isMine
										? "ml-6 bg-emerald-500/12 dark:bg-emerald-500/15"
										: "mr-6 bg-[var(--kb-surface-muted)]"
								}`}
							>
								<div className="flex items-baseline justify-between gap-2">
									<span className="font-semibold text-slate-900 dark:text-slate-200">
										{msg.user_name}
									</span>
									<span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
										{formatTime(msg.created_at)}
									</span>
								</div>
								<p className="mt-0.5 break-words text-slate-700 dark:text-slate-300">
									{msg.text}
								</p>
							</div>
						);
					})
				)}
				<div ref={listEndRef} />
			</div>

			<form
				onSubmit={handleSubmit}
				className="space-y-2 border-t border-[var(--kb-border-subtle)] p-4"
			>
				{error && (
					<p
						role="alert"
						className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
					>
						{error}
					</p>
				)}

				{auth ? (
					<div className="flex items-center gap-2">
						<label htmlFor="chat-input" className="sr-only">
							Chat message
						</label>
						<input
							id="chat-input"
							type="text"
							maxLength={300}
							value={text}
							onChange={(e) => setText(e.target.value)}
							placeholder="Cheer your team..."
							disabled={sending || cooldownSec > 0}
							className="min-w-0 flex-1 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:bg-[var(--kb-surface)] focus:outline-none focus:ring-2 focus:ring-emerald-500/25 disabled:opacity-60 dark:text-white dark:placeholder-slate-500 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/30"
						/>
						<button
							type="submit"
							disabled={sending || cooldownSec > 0 || !text.trim()}
							className="shrink-0 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:focus:ring-emerald-400"
						>
							{cooldownSec > 0 ? `${cooldownSec}s` : sending ? "..." : "Send"}
						</button>
					</div>
				) : (
					<button
						type="button"
						onClick={onRequireAuth}
						className="w-full rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-200/70 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:text-slate-200 dark:hover:bg-white/10 dark:focus:ring-emerald-400"
					>
						Sign in to join fan chat
					</button>
				)}
				{auth && (
					<p className="text-right font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
						{text.length}/300
					</p>
				)}
			</form>
		</section>
	);
}
