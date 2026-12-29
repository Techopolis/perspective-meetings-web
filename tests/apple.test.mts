import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { OAuthProvider } from "firebase/auth";
import { prepareApple, type AppleAuth } from "../src/lib/apple.ts";
import { providerProblem } from "../src/lib/providers.ts";

test("Apple's popup opens on click and returns a one-use credential for Firebase", async () => {
  let config: Parameters<AppleAuth["init"]>[0];
  let opened = false;
  const apple: AppleAuth = {
    init(options) {
      config = options;
    },
    async signIn() {
      opened = true;
      return { authorization: { state: config.state, id_token: "sample" } };
    },
  };
  const prepare = () => prepareApple(apple, "example.web", "https://www.example.org");
  const signIn = await prepare();
  assert.equal(opened, false);
  const result = signIn();
  assert.equal(opened, true);
  const tokens = await result;
  assert.deepEqual(config!, {
    clientId: "example.web",
    redirectURI: "https://www.example.org/",
    scope: "email",
    state: config!.state,
    nonce: createHash("sha256").update(tokens.rawNonce).digest("hex"),
    usePopup: true,
  });
  assert.ok(config!.state);
  const credential = new OAuthProvider("apple.com").credential(tokens);
  assert.equal(credential.providerId, "apple.com");
  assert.equal(credential.idToken, "sample");
  await assert.rejects(signIn(), /already started/);
  const first = config!;
  await (
    await prepare()
  )();
  assert.notEqual(config!.state, first.state);
  assert.notEqual(config!.nonce, first.nonce);
});

test("Apple sign-in rejects missing tokens, missing state and unrelated responses", async () => {
  for (const bad of ["token", "state", "mismatch"]) {
    let state: string;
    const signIn = await prepareApple(
      {
        init(options) {
          state = options.state;
        },
        async signIn() {
          return {
            authorization: {
              state: bad === "token" ? state : bad === "state" ? undefined : "different",
              id_token: bad === "token" ? undefined : "sample",
            },
          };
        },
      },
      "example.web",
      "https://example.org",
    );
    await assert.rejects(signIn(), /Invalid Apple response/);
  }
  assert.match(providerProblem("Apple", "user_cancelled_authorize"), /canceled/);
  assert.match(providerProblem("Apple", "popup_closed_by_user"), /canceled/);
  assert.match(providerProblem("Apple", "popup_blocked_by_browser"), /pop-up/);
});
