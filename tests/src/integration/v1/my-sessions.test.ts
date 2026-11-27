import { escape } from "mysql2";
import { type Test } from "supertest";
import { describe, expect, it } from "vitest";
import {
  api,
  execute,
  makeUser,
  query,
  registerUserWithId,
  UNAUTHENTICATED,
  type TestApiClient,
} from "./helpers.js";

const SESSIONS = "/api/v1/users/me/sessions";
const ELEVATE = "/api/auth2/elevate-session";
const CLI_CLIENT_ID = "stacks-cli";
// The CLI's User-Agent format; see backend-ts/src/lib/parse-session-user-agent.ts.
const CLI_USER_AGENT =
  "stacks-cli/1.2.3 (darwin 25.5.0; arm64; node/24.11.0; id=01ARZ3NDEKTSV4RRFFQ69G5FAV; profile=localhost; host=Ada%27s%20MacBook)";

const ELEVATION_REQUIRED = {
  type: "application_error",
  errors: {
    auth: {
      message:
        "Recent password confirmation required; POST /api/auth2/elevate-session",
    },
  },
};
const SESSION_NOT_FOUND = {
  type: "application_error",
  errors: { session: { message: "Session does not exist" } },
};

/** Sends `test` the way the CLI does: its User-Agent and a bearer token. */
function asCli(test: Test, token?: string): Test {
  test.set("User-Agent", CLI_USER_AGENT);
  return token ? test.set("Authorization", `Bearer ${token}`) : test;
}

/** Logs the CLI in through the device flow, approved by `web`'s user. */
async function deviceLogin(web: TestApiClient): Promise<string> {
  const code = await asCli(api().post("/api/auth2/device/code")).send({
    client_id: CLI_CLIENT_ID,
  });
  expect(code.status).toBe(200);
  const { device_code, user_code } = code.body;

  // Opening the code's page claims it for the signed-in user.
  const verify = await web.get(
    `/api/auth2/device?user_code=${encodeURIComponent(user_code)}`
  );
  expect(verify.status).toBe(200);
  const approve = await web
    .post("/api/auth2/device/approve")
    .send({ userCode: user_code });
  expect(approve.status).toBe(200);

  // Poll once: the server answers slow_down to polls under 5s apart.
  const token = await asCli(api().post("/api/auth2/device/token")).send({
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code,
    client_id: CLI_CLIENT_ID,
  });
  expect(token.status).toBe(200);
  return token.body.access_token;
}

async function sessionId(test: Test): Promise<string> {
  const resp = await test;
  expect(resp.status).toBe(200);
  return resp.body.session.id;
}

async function elevationsFor(id: string) {
  return query<{ expires_at: Date }>(
    `SELECT expires_at FROM session_elevations WHERE session_id = ${escape(id)}`
  );
}

describe("/api/v1/users/me/sessions", () => {
  it("runs from a CLI device login through elevation to revoking it", async () => {
    const { client: web, user } = await registerUserWithId(
      makeUser("ada"),
      // This test needs to use the real login to ensure the session hook works
      { registerWithSlowHash: true }
    );
    const cliToken = await deviceLogin(web);
    const cli = (test: Test) => asCli(test, cliToken);
    const webSessionId = await sessionId(web.get("/api/auth2/get-session"));
    const cliSessionId = await sessionId(
      cli(api().get("/api/auth2/get-session"))
    );

    const unelevated = await web.get(SESSIONS);
    expect(unelevated.status).toBe(403);
    expect(unelevated.body).toEqual(ELEVATION_REQUIRED);

    // Elevation belongs to the session, not the user.
    const cliElevate = await cli(api().post(ELEVATE)).send({
      password: user.password,
    });
    expect(cliElevate.status).toBe(200);
    expect((await cli(api().get(SESSIONS))).status).toBe(200);
    const webUnelevated = await web.get(SESSIONS);
    expect(webUnelevated.status).toBe(403);
    expect(webUnelevated.body).toEqual(ELEVATION_REQUIRED);
    const unelevatedRevoke = await web.delete(`${SESSIONS}/${cliSessionId}`);
    expect(unelevatedRevoke.status).toBe(403);
    expect(unelevatedRevoke.body).toEqual(ELEVATION_REQUIRED);
    expect((await cli(api().get(SESSIONS))).status).toBe(200);

    const wrongPassword = await web.post(ELEVATE).send({ password: "nope" });
    expect(wrongPassword.status).toBe(400);
    expect(await elevationsFor(webSessionId)).toEqual([]);

    const elevate = await web.post(ELEVATE).send({ password: user.password });
    expect(elevate.status).toBe(200);
    const [elevation] = await elevationsFor(webSessionId);
    expect(elevation?.expires_at.toISOString()).toBe(elevate.body.expiresAt);

    // Re-confirming extends the session's one elevation.
    const reElevate = await web.post(ELEVATE).send({ password: user.password });
    expect(reElevate.status).toBe(200);
    const extended = await elevationsFor(webSessionId);
    expect(extended).toHaveLength(1);
    expect(extended[0]!.expires_at.getTime()).toBeGreaterThan(
      elevation!.expires_at.getTime()
    );

    const list = await web.get(SESSIONS);
    expect(list.status).toBe(200);
    expect(list.body.pagination).toEqual({ total: 2, page: 1, perPage: 20 });
    expect(list.body.items).toEqual([
      expect.objectContaining({
        id: webSessionId,
        currentSession: true,
        variant: "web",
        metadata: expect.objectContaining({
          variant: "web",
          deviceType: "desktop",
        }),
      }),
      expect.objectContaining({
        id: cliSessionId,
        currentSession: false,
        variant: "cli",
        metadata: expect.objectContaining({
          variant: "cli",
          os: "macOS",
          osVersion: "25.5.0",
          arch: "arm64",
          hostname: "Ada's MacBook",
          cliVersion: "1.2.3",
          nodeVersion: "24.11.0",
          id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
          profile: "localhost",
        }),
      }),
    ]);

    const revoke = await web.delete(`${SESSIONS}/${cliSessionId}`);
    expect(revoke.status).toBe(204);
    const revoked = await cli(api().get("/api/v1/users/me"));
    expect(revoked.status).toBe(401);
    expect(revoked.body).toEqual(UNAUTHENTICATED);
    expect(await elevationsFor(cliSessionId)).toEqual([]);

    const again = await web.delete(`${SESSIONS}/${cliSessionId}`);
    expect(again.status).toBe(404);
    expect(again.body).toEqual(SESSION_NOT_FOUND);
  });

  it("refuses an elevation once its expiry has passed", async () => {
    const { client, user } = await registerUserWithId(makeUser("lapsed"));
    const id = await sessionId(client.get("/api/auth2/get-session"));
    const elevate = await client.post(ELEVATE).send({
      password: user.password,
    });
    expect(elevate.status).toBe(200);

    // UTC_TIMESTAMP, not NOW(): the backend stores these datetimes as UTC.
    async function expireAt(sqlTime: string) {
      await execute(
        `UPDATE session_elevations SET expires_at = ${sqlTime} WHERE session_id = ${escape(id)}`
      );
      return client.get(SESSIONS);
    }

    expect(
      (await expireAt("UTC_TIMESTAMP(3) + INTERVAL 1 MINUTE")).status
    ).toBe(200);

    // Do not test with 0 interval offset because it is non-deterministic
    // depending on the ms time difference between queries

    const lapsed = await expireAt("UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE");
    expect(lapsed.status).toBe(403);
    expect(lapsed.body).toEqual(ELEVATION_REQUIRED);
  });

  it("doesn't let one user see through or revoke another's session", async () => {
    const alice = await registerUserWithId(makeUser("alice"));
    const bob = await registerUserWithId(makeUser("bob"));
    const aliceSessionId = await sessionId(
      alice.client.get("/api/auth2/get-session")
    );

    const aliceElevate = await alice.client
      .post(ELEVATE)
      .send({ password: alice.user.password });
    expect(aliceElevate.status).toBe(200);
    expect((await bob.client.get(SESSIONS)).status).toBe(403);

    const bobElevate = await bob.client
      .post(ELEVATE)
      .send({ password: bob.user.password });
    expect(bobElevate.status).toBe(200);
    const bobList = await bob.client.get(SESSIONS);
    expect(bobList.body.items.map((s: { id: string }) => s.id)).not.toContain(
      aliceSessionId
    );

    const revoke = await bob.client.delete(`${SESSIONS}/${aliceSessionId}`);
    expect(revoke.status).toBe(404);
    expect(revoke.body).toEqual(SESSION_NOT_FOUND);
    expect((await alice.client.get(SESSIONS)).status).toBe(200);
  });
});
