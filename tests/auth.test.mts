import assert from "node:assert/strict";
import { test } from "node:test";
import { authDestination, authProblem } from "../src/lib/auth.ts";

test("sign-in, signup and recovery pages respect the existing session", () => {
  for (const mode of ["login", "signup", "forgot-password"]) {
    assert.equal(authDestination(mode, null), null);
    assert.equal(authDestination(mode, { emailVerified: false }), "/verify-email");
    assert.equal(authDestination(mode, { emailVerified: true }), "/");
  }
  assert.equal(authDestination("verify-email", null), "/login");
  assert.equal(authDestination("verify-email", { emailVerified: false }), null);
  assert.equal(authDestination("verify-email", { emailVerified: true }), "/");
});

test("sign-in pages give actionable feedback without showing raw account errors", () => {
  assert.match(authProblem({ code: "auth/email-already-in-use" }), /resetting/);
  assert.match(authProblem({ code: "auth/weak-password" }), /password/);
  assert.match(authProblem({ error: "user_cancelled_authorize" }, "Apple"), /canceled/);
  assert.match(authProblem({ code: "auth/popup-blocked" }, "Google"), /pop-up/);
  assert.doesNotMatch(authProblem(new Error("alex@example.org")), /example.org/);
});
