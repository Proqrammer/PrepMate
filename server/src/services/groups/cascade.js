import { SharedSet } from '../../models/index.js';

/** Subject deletion (W3 #13): shared snapshots stay in their groups (they are copies); only the back-reference goes. */
export async function detachSubjectFromSets(subjectId) {
  await SharedSet.updateMany({ sourceSubject: subjectId }, { $set: { sourceSubject: null } });
}
