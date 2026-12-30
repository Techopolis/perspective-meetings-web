"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useAccount, type Account } from "../use-account";

type Session = {
  account: Account;
  email: string;
  setEmail: (value: string) => void;
  verification: string;
  setVerification: (value: string) => void;
};

const SessionContext = createContext<Session | null>(null);

// Keep the email between the login and reset pages without putting it in
// browser history, query strings or persistent storage. Passwords stay in the form.
export function AuthSession({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [email, setEmail] = useState("");
  const [verification, setVerification] = useState("");
  return (
    <SessionContext.Provider value={{ account, email, setEmail, verification, setVerification }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useAuthSession() {
  const session = useContext(SessionContext);
  if (!session) throw Error("Missing authentication layout");
  return session;
}
