/** Files chosen before the student has an account, or on another page: they wait in this tab, never on a disk or a server. */
let waiting = [];

export const keepFiles = (files) => {
  waiting = files;
};
export const waitingFiles = () => waiting;

/** The files, once: a second call gets nothing. */
export function takeFiles() {
  const files = waiting;
  waiting = [];
  return files;
}
