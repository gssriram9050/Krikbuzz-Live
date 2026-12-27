interface LogoProps {
	className?: string;
}

/**
 * Original geometric Krikbuzz Live mark: cricket ball seam paired with a live signal arc.
 * Matches public/favicon.svg in exact proportions, seam angle, and edge definition.
 */
export function Logo({ className = "h-8 w-8" }: LogoProps) {
	return (
		<svg
			viewBox="0 0 32 32"
			fill="none"
			aria-hidden="true"
			className={className}
		>
			<rect width="32" height="32" rx="8" fill="#10B981" />
			<rect
				x="0.75"
				y="0.75"
				width="30.5"
				height="30.5"
				rx="7.25"
				stroke="#0F172A"
				strokeOpacity="0.14"
				strokeWidth="1.5"
			/>
			<circle cx="14.5" cy="17.5" r="8.25" stroke="#0B0F14" strokeWidth="2.2" />
			<path
				d="M9.7 11.7C11.9 14.4 13.7 16.6 16.1 19.5C17.3 20.9 18.3 22.2 19.3 23.3"
				stroke="#0B0F14"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<path
				d="M12.4 10C14.6 12.7 16.4 14.9 18.8 17.8C20 19.2 21 20.5 22 21.6"
				stroke="#0B0F14"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeDasharray="1.6 2.4"
			/>
			<circle cx="24.8" cy="7.2" r="2.2" fill="#0B0F14" />
			<path
				d="M20.8 4.8A6 6 0 0 1 27.2 11.2"
				stroke="#0B0F14"
				strokeWidth="1.9"
				strokeLinecap="round"
			/>
		</svg>
	);
}
