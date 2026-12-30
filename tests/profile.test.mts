import assert from "node:assert/strict";
import { test } from "node:test";
import { accountProfile, gravatarUrl } from "../src/lib/profile.ts";

const user = { displayName: "  Morgan A Chen  ", email: "user@example.com", emailVerified: true };

test("the account button prefers the My Techopolis name and falls back to a username", () => {
  assert.deepEqual(accountProfile(user), { name: "Morgan A Chen", initials: "MC", avatarEmail: user.email });
  for (const displayName of [null, "  ", user.email]) {
    assert.deepEqual(accountProfile({ ...user, displayName }), {
      name: "user",
      initials: "U",
      avatarEmail: user.email,
    });
  }
  assert.equal(accountProfile({ ...user, email: null, displayName: null }).name, "Account");
});

test("skip Gravatar for Apple relay addresses, missing addresses and unverified users", async () => {
  const relay = { ...user, email: "example@privaterelay.appleid.com" };
  assert.equal(accountProfile({ ...relay, displayName: null }).name, "Apple account");
  for (const account of [relay, { ...user, email: null }, { ...user, emailVerified: false }]) {
    const { avatarEmail, name } = accountProfile(account);
    assert.equal(name, "Morgan A Chen");
    assert.equal(avatarEmail, "");
    assert.equal(await gravatarUrl(avatarEmail), undefined);
  }
});

test("Gravatar uses a normalized SHA-256 email hash and requests no default image", async () => {
  assert.equal(
    await gravatarUrl(" USER@Example.com "),
    "https://gravatar.com/avatar/b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514?s=80&d=404&r=g",
  );
});

test("Meetings overrides stay separate from the account name and honor relay privacy", () => {
  const settings = { fullName: "Taylor Doe", picture: "initials", jobTitle: null, bio: null };
  const profile = accountProfile({ ...user, email: "x@privaterelay.appleid.com" }, settings);
  assert.deepEqual(profile, { name: "Taylor Doe", initials: "TD", avatarEmail: "" });
  assert.deepEqual(accountProfile(user, { ...settings, fullName: null }), accountProfile(user));
});
