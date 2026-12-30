import { AuthPage } from "../auth-page";

export const metadata = { title: "Verify your email | Perspective Meetings" };

export default function Page() {
  return <AuthPage mode="verify-email" />;
}
