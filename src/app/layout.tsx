import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Perspective Meetings",
  description: "Save meeting links, organize them in folders and join from your browser.",
  icons: { icon: "/meetings.svg" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
