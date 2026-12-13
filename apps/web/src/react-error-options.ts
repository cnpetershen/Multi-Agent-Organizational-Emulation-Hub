// React's default error handlers print the error and component stack. These may contain
// prompts, model output, or other user data; only emit a fixed diagnostic instead.
function reportReactFailure(): void {
  console.error('[maoeh] web.render_failed');
}

export const reactErrorOptions = {
  onCaughtError: reportReactFailure,
  onUncaughtError: reportReactFailure,
  onRecoverableError: reportReactFailure,
};
