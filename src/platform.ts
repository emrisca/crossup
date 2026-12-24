/** Whether the app is running on a Mac, where programs have no `.exe`. */
export const isMac = navigator.userAgent.includes("Mac");

/** A program name to show as an example. */
export const exampleProgram = (windows: string, mac: string) => (isMac ? mac : windows);
