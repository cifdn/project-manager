import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/ui/Nav";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: "OpenPM — AI Project Manager",
	description: "Automated AI project manager — monitor Slack, GitHub, Gmail & Calendar in one review interface.",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en">
			<body className={`${geistSans.variable} antialiased bg-gray-50 min-h-screen`}>
				<Nav />
				<main className="max-w-5xl mx-auto px-4 py-6">{children}</main>
			</body>
		</html>
	);
}
