import { PUBLISH_FROM_CLI } from "#src/pubs/publish-from-cli.js";

/** What to do about a missing version description, in `push` and `publish`. */
export function versionNoteAdvice(command?: string): string {
  return PUBLISH_FROM_CLI
    ? `pass --note${command ? ` to ${command}` : ""} to describe what changed in this version`
    : "describe what changed in this version when you publish it from the web UI";
}
