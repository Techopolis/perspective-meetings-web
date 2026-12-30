import Link from "next/link";
import type { ReactNode } from "react";
import { AuthSession } from "./session";
import "./auth.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <div className="auth-brand" aria-hidden="true">
        <img src="/meetings-128.png" width="56" height="56" alt="" />
        <p>Perspective Meetings</p>
        <span>Keep your meeting links in one place and join from any device.</span>
      </div>
      <main className="auth-main" id="main" tabIndex={-1}>
        <Link href="/" className="brand">
          Perspective Meetings
        </Link>
        <div className="auth-content">
          <AuthSession>{children}</AuthSession>
        </div>
      </main>
    </div>
  );
}
