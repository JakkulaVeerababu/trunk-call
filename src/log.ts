/**
 * Messages for the log of the server. They never hold what a caller said.
 * Many tests let something fail on purpose, so they stay quiet there. DEBUG=1 shows them again.
 */
const quiet = Boolean(process.env.NODE_TEST_CONTEXT) && process.env.DEBUG !== "1";

export const logInfo = (...parts: unknown[]): void => {
  if (!quiet) console.log(...parts);
};
export const logError = (...parts: unknown[]): void => {
  if (!quiet) console.error(...parts);
};
