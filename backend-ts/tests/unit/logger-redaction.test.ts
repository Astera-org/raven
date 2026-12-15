import { logger } from "#src/lib/logger.js";
import { describe, expect, it } from "vitest";
import { captureLogLines } from "./helpers/capture-log-lines.js";

const logged = captureLogLines();

function captureLogLine(log: () => void): Record<string, unknown> {
  logged.length = 0;
  log();
  expect(logged).toHaveLength(1);
  return logged[0] ?? {};
}

describe("logger redaction", () => {
  it("redacts credential fields at the top level and one level down", () => {
    const logged = captureLogLine(() =>
      logger.info(
        {
          password: "hunter2",
          token: "t0k3n",
          google: { private_key: "-----BEGIN PRIVATE KEY-----", project: "p" },
          oauth: { access_token: "ya29", refresh_token: "1//r" },
          publicationId: "01JF0000000000000000000000",
        },
        "credentials"
      )
    );

    expect(logged).toMatchObject({
      password: "[redacted]",
      token: "[redacted]",
      google: { private_key: "[redacted]", project: "p" },
      oauth: { access_token: "[redacted]", refresh_token: "[redacted]" },
      publicationId: "01JF0000000000000000000000",
    });
  });

  it("redacts authorization and cookie headers, keeping the rest", () => {
    const logged = captureLogLine(() =>
      logger.info(
        {
          headers: {
            authorization: "Bearer abc",
            cookie: "session=1",
            "set-cookie": "session=2",
            accept: "application/json",
          },
          req: { headers: { authorization: "Bearer def", cookie: "s=3" } },
        },
        "headers"
      )
    );

    expect(logged).toMatchObject({
      headers: {
        authorization: "[redacted]",
        cookie: "[redacted]",
        "set-cookie": "[redacted]",
        accept: "application/json",
      },
      req: { headers: { authorization: "[redacted]", cookie: "[redacted]" } },
    });
  });

  it("redacts capitalised credential fields and headers", () => {
    const logged = captureLogLine(() =>
      logger.info(
        {
          Password: "hunter2",
          oauth: { AccessToken: "ya29" },
          headers: {
            Authorization: "Bearer abc",
            "Set-Cookie": "session=2",
            Accept: "application/json",
          },
          response: { headers: { Cookie: "s=3" } },
        },
        "capitalised"
      )
    );

    expect(logged).toMatchObject({
      Password: "[redacted]",
      oauth: { AccessToken: "[redacted]" },
      headers: {
        Authorization: "[redacted]",
        "Set-Cookie": "[redacted]",
        Accept: "application/json",
      },
      response: { headers: { Cookie: "[redacted]" } },
    });
  });

  it("redacts credential fields on serialized errors, keeping the message", () => {
    const err = Object.assign(new Error("request failed"), {
      apiKey: "key-123",
    });
    const logged = captureLogLine(() => logger.error({ err }, "failed"));

    expect(logged.err).toMatchObject({
      message: "request failed",
      apiKey: "[redacted]",
    });
    expect(err.apiKey).toBe("key-123");
  });
});
