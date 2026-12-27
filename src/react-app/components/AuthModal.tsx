import { type FormEvent, useEffect, useState } from "react";
import type { AuthState } from "../types";

interface AuthModalProps {
	initialMode?: "login" | "signup";
	onClose: () => void;
	onSuccess: (auth: AuthState) => void;
}

export function AuthModal({ initialMode = "login", onClose, onSuccess }: AuthModalProps) {
	const [mode, setMode] = useState<"login" | "signup">(initialMode);
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		setError(null);
		setSubmitting(true);

		try {
			const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
			const body =
				mode === "login"
					? { email: email.trim(), password }
					: { email: email.trim(), password, name: name.trim() };

			const res = await fetch(endpoint, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json()) as { token?: string; user?: AuthState["user"]; error?: string };

			if (!res.ok || !data.token || !data.user) {
				throw new Error(data.error ?? `Authentication failed (${res.status})`);
			}

			onSuccess({ token: data.token, user: data.user });
			setPassword("");
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Something went wrong");
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="auth-modal-title"
			className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4 dark:bg-black/70"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div className="w-full max-w-md rounded-t-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] p-5 shadow-2xl sm:rounded-2xl sm:p-6">
				<div className="flex items-center justify-between gap-4">
					<h2 id="auth-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-50">
						{mode === "login" ? "Sign in to Krikbuzz Live" : "Create your fan account"}
					</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close dialog"
						className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white dark:focus:ring-emerald-400"
					>
						✕
					</button>
				</div>

				<div className="mt-4 grid grid-cols-2 rounded-xl border border-[var(--kb-border-subtle)] bg-[var(--kb-surface-muted)] p-1">
					<button
						type="button"
						onClick={() => {
							setMode("login");
							setError(null);
						}}
						className={`rounded-lg py-1.5 text-sm font-medium transition ${
							mode === "login"
								? "bg-[var(--kb-surface)] text-slate-900 shadow-sm dark:bg-white/10 dark:text-white"
								: "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
						}`}
					>
						Log in
					</button>
					<button
						type="button"
						onClick={() => {
							setMode("signup");
							setError(null);
						}}
						className={`rounded-lg py-1.5 text-sm font-medium transition ${
							mode === "signup"
								? "bg-[var(--kb-surface)] text-slate-900 shadow-sm dark:bg-white/10 dark:text-white"
								: "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
						}`}
					>
						Sign up
					</button>
				</div>

				<form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
					{mode === "signup" && (
						<div>
							<label
								htmlFor="auth-name"
								className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
							>
								Display name
							</label>
							<input
								id="auth-name"
								type="text"
								required
								autoComplete="name"
								value={name}
								onChange={(e) => setName(e.target.value)}
								placeholder="Aarav Sharma"
								className="w-full rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:bg-[var(--kb-surface)] focus:outline-none focus:ring-2 focus:ring-emerald-500/25 dark:text-white dark:placeholder-slate-500 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/30"
							/>
						</div>
					)}

					<div>
						<label
							htmlFor="auth-email"
							className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
						>
							Email
						</label>
						<input
							id="auth-email"
							type="email"
							required
							autoComplete="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							placeholder="fan@krikbuzz.live"
							className="w-full rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:bg-[var(--kb-surface)] focus:outline-none focus:ring-2 focus:ring-emerald-500/25 dark:text-white dark:placeholder-slate-500 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/30"
						/>
					</div>

					<div>
						<label
							htmlFor="auth-password"
							className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
						>
							Password
						</label>
						<input
							id="auth-password"
							type="password"
							required
							minLength={mode === "signup" ? 8 : 1}
							autoComplete={mode === "login" ? "current-password" : "new-password"}
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							placeholder={mode === "signup" ? "At least 8 characters" : "••••••••"}
							className="w-full rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:bg-[var(--kb-surface)] focus:outline-none focus:ring-2 focus:ring-emerald-500/25 dark:text-white dark:placeholder-slate-500 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/30"
						/>
					</div>

					{error && (
						<p
							role="alert"
							className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
						>
							{error}
						</p>
					)}

					<button
						type="submit"
						disabled={submitting}
						className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:focus:ring-emerald-400"
					>
						{submitting ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
					</button>
				</form>
			</div>
		</div>
	);
}
