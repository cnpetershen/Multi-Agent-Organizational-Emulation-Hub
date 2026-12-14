# Diagnostic privacy

Runtime diagnostic logs use the closed event catalog in `packages/observability/src/safe-log.ts`.
Only the numeric fields listed for each event are emitted; strings, errors, unknown fields,
prompts and model responses are discarded. Add events deliberately and do not pass raw content
to `console` or other log sinks. The browser's fixed React error handler exists separately to
preserve the frontend/backend dependency boundary. Error messages and stacks are not rendered.

The browser regression runner records fixed status, error category and phase identifiers.
Child stdout and stderr are discarded after classification. Screenshots remain separate test artifacts.

The application event store is business state used for replay, not a diagnostic log. It can
contain task, communication and model-derived content. Likewise, explicit delivery exports,
browser downloads and screenshots may contain sensitive data; protect and share them accordingly.
The logger does not sanitize those artifacts or third-party tools and cannot detect every secret.

Old logs are not rewritten or deleted by an update. Restrict access to existing logs, inspect
them locally and rotate credentials if a real credential is found. Rebuild and restart existing
services to load the new logging and security behavior. Delivered-program execution remains
disabled until a separately validated isolation backend exists.
