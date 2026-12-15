---
description: Read the backend's logs, follow one request through them, and send logs, traces and metrics to OpenObserve or another OpenTelemetry collector.
---

(deployers:logs-and-traces)=

# Logs, traces and metrics

The backend writes one JSON line per log entry.
Every line written while a request or a background job runs carries that work's trace ID, so one ID finds everything a request did, including the jobs it queued.

## Where logs go

- **stdout**, always.
  In Docker, read them with `docker logs` or your platform's log view.
- **A log file**, unless `SERVER_DEBUG` is on or `LOG_TO_FILE` is `false`.
  It's `logs/raven.log` by default, relative to the working directory, which is `/app/logs/raven.log` in the Docker image.
  Put that folder on a volume to keep it across redeploys.
  A new file starts every day and at 50 MB (`LOG_ROTATION` and `LOG_MAX_SIZE`).
  Old files are never deleted, so clean them up or send the logs elsewhere.
- **An OpenTelemetry collector**, when `OTLP_ENDPOINT` is set.
  See [Send logs, traces and metrics to a collector](#deployers:otlp).

`LOG_LEVEL` sets the lowest level written to all of them.
All these settings are in the [backend settings](./configuration.md#backend-settings).

## What a line holds

Here's the line for one request, spread over several lines for reading:

```json
{
  "label": "info",
  "level": 30,
  "time": 1796758141209,
  "pid": 29,
  "hostname": "api-1",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "span_id": "00f067aa0ba902b7",
  "trace_flags": "01",
  "userId": "01JF6Q4ZAR0000000000000001",
  "method": "GET",
  "path": "/api/v1/orgs",
  "status": 200,
  "ms": 12,
  "msg": "HTTP request"
}
```

```{list-table}
:header-rows: 1

* - Field
  - What it holds
* - `time`
  - When, in milliseconds since 1 January 1970 (UTC)
* - `level`, `label`
  - The level as a number (`30`) and as a word (`info`)
* - `msg`
  - What happened
* - `trace_id`, `span_id`
  - The request or job the line belongs to. Startup and shutdown lines have none
* - `userId`
  - The signed-in user's ID, on lines from their requests
* - `err`
  - An error's type, message, and stack
```

## Follow one request

Every API response has an `X-Trace-Id` header.

1. Copy it from the response.
   In your browser's developer tools, open the request in the Network tab and look at its response headers.
   With curl, add `-i` to see the headers.
2. Search the logs for it, for example with `docker logs <container> 2>&1 | grep '"trace_id":"<id>"'`, or with `grep` on the log file.

Lines from jobs the request queued, such as copying media after an import, have the same `trace_id`.
Raven ignores trace IDs that callers send in a `traceparent` header, so every request starts a new trace.

(deployers:otlp)=

## Send logs, traces and metrics to a collector

The backend can send three kinds of data, called signals, to any service that accepts OpenTelemetry's OTLP over HTTP, such as [OpenObserve](#deployers:openobserve) or an OpenTelemetry Collector:

- **Traces** show how long each part of a request took.
  Each API request gets a span named by its route, like `GET /api/v1/orgs`, and the job queue and the sign-in library add spans of their own.
  Request URLs are recorded without their query strings.
- **Logs** are the lines the backend writes to stdout, at `LOG_LEVEL` and above, linked to their traces.
  Their `hostname` and `pid` are sent as `host.name` and `process.pid` on the service instead of on each record, and traces and metrics carry them too.
- **Metrics** are totals and timings, sent every 60 seconds: how long requests take by route and status, how many are in progress, and for each job queue, how many jobs it holds in each state and how long they take to run.
  They record the route, like `/api/v1/orgs/:id`, never the URL.

These settings control it:

- `OTLP_ENDPOINT`: the collector's OTLP/HTTP base URL, like `http://otel-collector:4318`.
  The backend adds each signal's path, such as `/v1/traces`.
- `OTLP_HEADERS`: headers to send with every export, usually to sign in, as `key=value` pairs separated by commas, like `Authorization=Basic abc123`.
  Values can be URL-encoded, so `Authorization=Basic%20abc123` works too.
  The backend never logs them.
- `OTLP_SIGNALS`: which signals to send, `["traces", "logs", "metrics"]` by default.
  Narrow it for a collector that takes only some of them, such as Jaeger, which takes only traces.
- `OTLP_SERVICE_NAME`: the name everything is sent under, `raven-backend` by default.

Restart the backend after changing them.
At startup it logs `Telemetry configured`, with the endpoint's origin and the signals it sends.
Without an endpoint, nothing is sent, and log lines still carry trace IDs.

If nothing arrives at the collector, look in the backend's own logs for lines with `"source": "opentelemetry"`.
They report failed exports, such as a wrong address or a rejected `OTLP_HEADERS` sign-in.
These lines go to stdout and the log file only, never to the collector.

(deployers:openobserve)=

## Example: OpenObserve

[OpenObserve](https://openobserve.ai) stores logs, traces and metrics and shows them in a web UI, from a single container.
It's a one-click service on Coolify, and the Docker Compose files in `deploy/local/` run it too.

1. Start OpenObserve.
   On Coolify, add the one-click OpenObserve service.
   Elsewhere, run the `public.ecr.aws/zinclabs/openobserve` image with a volume on `/data` and `ZO_DATA_DIR=/data`.
2. Set its root user with `ZO_ROOT_USER_EMAIL` and `ZO_ROOT_USER_PASSWORD` before it first starts.
   OpenObserve creates the user then, and ignores later changes to these.
   Coolify's template generates the password, but the email defaults to `root@example.com`.
3. Let the backend reach it, on the same Docker network or at its URL.
   The web UI and the OTLP endpoint share port 5080.
4. Get the credentials.
   OpenObserve's Data sources page shows the traces endpoint and an `Authorization` header to copy, under Custom, then Traces.
   The same header works for logs and metrics.
   Or build the header from the root user: `printf '%s' 'email:password' | base64` prints what goes after `Basic `.
5. Set the backend's OTLP settings, then restart it:

   ```toml
   OTLP_ENDPOINT = "http://openobserve:5080/api/default"
   OTLP_HEADERS = "Authorization=Basic <credentials>"
   ```

   Use the host name the backend reaches OpenObserve at.
   `default` is the organization OpenObserve creates for you, and the backend adds each signal's path.
   The header holds a credential, so keep it in an environment variable rather than in `raven.toml`.

Requests then show up on OpenObserve's Traces page, log lines on its Logs page, and metrics on its Metrics page, all with `raven-backend` as the service name.

OpenObserve keeps data for 10 years unless you set `ZO_COMPACT_DATA_RETENTION_DAYS` (at least 3) or a retention period per stream in its UI.
It also sends anonymous usage statistics to its makers unless `ZO_TELEMETRY` is `false`, which Coolify's template sets by default.

## What stays out of the logs

- Credential fields, such as passwords, tokens, and `Authorization` headers, are replaced with `[redacted]`.
- When `LOG_SCRUB_SENSITIVE` is on, the backend also leaves out the values in failed database queries and duplicate-key errors, URL query strings, and the contents of emails it skips because email isn't configured.

`LOG_SCRUB_SENSITIVE` is on unless `SERVER_DEBUG` is, so staging servers holding a copy of real data are covered too.
In production it's on even if `SERVER_DEBUG` was left on by mistake.
Set `LOG_SCRUB_SENSITIVE = false` to keep these values for debugging, on a server with no real data.
Logs sent to a collector are the same lines, so the same values are left out.
Traces leave them out of the errors recorded on failed requests and jobs too, under the same setting.
