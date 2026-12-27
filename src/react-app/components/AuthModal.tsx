import { type FormEvent, useEffect, useState } from "react";
import type { AuthState } from "../types";

interface AuthModalProps {
	open: boolean;
	onClose: () => void;
	onSuccess: (auth: AuthState) => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
	const [mode, setMode] = useState<"login" | "signup">("login");
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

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
			className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div className="w-full max-w-md rounded-t-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:rounded-2xl sm:p-6">
				<div className="flex items-center justify-between gap-4">
					<h2 id="auth-modal-title" className="text-lg font-bold text-white">
						{mode === "login" ? "Sign in to Krikbuzz Live" : "Create your fan account"}
					</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close dialog"
						className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
					>
						✕
					</button>
				</div>

				<div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-950 p-1">
					<button
						type="button"
						onClick={() => {
							setMode("login");
							setError(null);
						}}
						className={`rounded-lg py-1.5 text-sm font-medium transition ${
							mode === "login"
								? "bg-slate-800 text-white shadow"
								: "text-slate-400 hover:text-slate-200"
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
								? "bg-slate-800 text-white shadow"
								: "text-slate-400 hover:text-slate-200"
						}`}
					>
						Sign up
					</button>
				</div>

				<form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
					{mode === "signup" && (
						<div>
							<label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-slate-300">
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
								className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
							/>
						</div>
					)}

					<div>
						<label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-slate-300">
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
							className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
						/>
					</div>

					<div>
						<label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-slate-300">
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
							className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
						/>
					</div>

					{error && (
						<p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
							{error}
						</p>
					)}

					<button
						type="submit"
						disabled={submitting}
						className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60"
					>
						{submitting ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
					</button>
				</form>
			</div>
		</div>
	);
}
