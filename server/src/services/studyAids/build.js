/** Pure entry point shared by the inline path and the worker thread. */
import { buildCheatSheet } from '../cheatsheet/build.js';
import { buildConceptMap } from '../conceptMap/build.js';

const BUILDERS = { cheatsheet: buildCheatSheet, conceptMap: buildConceptMap };

/** `input.mastery` is an array of [topicId, value] entries (plain data can be sent to a worker). */
export const buildAid = (kind, input) => BUILDERS[kind]({ ...input, mastery: new Map(input.mastery) });
