import { AuthPage } from "../auth-page";

export const metadata = { title: "Reset password | Perspective Meetings" };

export default function Page() {
  return <AuthPage mode="forgot-password" />;
}
