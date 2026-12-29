import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Perspective Meetings",
  description: "Save meeting links, organize them in folders and join from your browser.",
  icons: {
    icon: [
      { url: "/meetings-32.png", sizes: "32x32", type: "image/png" },
      { url: "/meetings-128.png", sizes: "128x128", type: "image/png" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "256x256", type: "image/png" },
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
