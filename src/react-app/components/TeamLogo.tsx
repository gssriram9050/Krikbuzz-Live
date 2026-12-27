import { getShortTeamCode } from "../lib/cricket";

interface TeamLogoProps {
	name: string;
	size?: "sm" | "md";
	className?: string;
}

/**
 * Original geometric SVG team crests for Scoreboard display in Dark & Light modes.
 */
export function TeamLogo({ name, size = "md", className = "" }: TeamLogoProps) {
	const dims = size === "sm" ? "h-6 w-6" : "h-9 w-9";
	const lower = name.toLowerCase();

	if (lower.includes("mumbai")) {
		return (
			<svg
				viewBox="0 0 36 36"
				fill="none"
				aria-hidden="true"
				className={`${dims} shrink-0 ${className}`}
			>
				<path
					d="M18 3L31 7.5V17.2C31 24.8 25.4 30.8 18 33C10.6 30.8 5 24.8 5 17.2V7.5L18 3Z"
					fill="#0284C7"
				/>
				<path
					d="M18 4.4L29.6 8.4V17.2C29.6 24 24.6 29.4 18 31.5C11.4 29.4 6.4 24 6.4 17.2V8.4L18 4.4Z"
					stroke="#BAE6FD"
					strokeOpacity="0.45"
					strokeWidth="1.2"
				/>
				<path
					d="M11 23V13.5L15 18.2L18 12.5L21 18.2L25 13.5V23"
					stroke="#FFFFFF"
					strokeWidth="2.2"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}

	if (lower.includes("bengaluru")) {
		return (
			<svg
				viewBox="0 0 36 36"
				fill="none"
				aria-hidden="true"
				className={`${dims} shrink-0 ${className}`}
			>
				<path
					d="M18 3L31 7.5V17.2C31 24.8 25.4 30.8 18 33C10.6 30.8 5 24.8 5 17.2V7.5L18 3Z"
					fill="#DC2626"
				/>
				<path
					d="M18 4.4L29.6 8.4V17.2C29.6 24 24.6 29.4 18 31.5C11.4 29.4 6.4 24 6.4 17.2V8.4L18 4.4Z"
					stroke="#FDE68A"
					strokeOpacity="0.5"
					strokeWidth="1.2"
				/>
				<path
					d="M18 10L24.5 17.5L18 25L11.5 17.5L18 10Z"
					stroke="#FBBF24"
					strokeWidth="2"
					strokeLinejoin="round"
				/>
				<circle cx="18" cy="17.5" r="2.6" fill="#FFFFFF" />
			</svg>
		);
	}

	const code = getShortTeamCode(name);
	return (
		<svg
			viewBox="0 0 36 36"
			fill="none"
			aria-hidden="true"
			className={`${dims} shrink-0 ${className}`}
		>
			<path
				d="M18 3L31 7.5V17.2C31 24.8 25.4 30.8 18 33C10.6 30.8 5 24.8 5 17.2V7.5L18 3Z"
				fill="#059669"
			/>
			<path
				d="M18 4.4L29.6 8.4V17.2C29.6 24 24.6 29.4 18 31.5C11.4 29.4 6.4 24 6.4 17.2V8.4L18 4.4Z"
				stroke="#A7F3D0"
				strokeOpacity="0.45"
				strokeWidth="1.2"
			/>
			<text
				x="18"
				y="21"
				textAnchor="middle"
				fill="#FFFFFF"
				fontSize="11"
				fontWeight="800"
				fontFamily="Inter, system-ui, sans-serif"
			>
				{code}
			</text>
		</svg>
	);
}
