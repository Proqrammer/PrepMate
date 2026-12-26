/**
 * Works through the set-up of a course: create it, send and read the slides, sort them by topic, add the
 * lecturer's question list. It lives outside React, so it goes on while the student opens another page.
 * Every step remembers what is finished: trying again never repeats it and never makes a second course.
 */
const IDLE = Object.freeze({ status: 'idle' });
const POLL_MS = 2500;
const MAX_POLL_FAILURES = 5;
const LIST_CHECKS = 5;
const FIRST_POLL_MS = 700;
const FIRST_CHECKS = 85; // about a minute; the notes go on by themselves

const isList = (material) => material.role === 'exam_questions';
const isSameFile = (material, file) => material.originalName === file.name && material.size === file.size;
const isBusy = (job) => ['queued', 'running'].includes(job?.status);
const statusOf = (error) => error?.response?.status ?? null;

/** A step that stopped for a reason the student can act on. */
class Stop extends Error {
  constructor(problem) {
    super(problem.kind);
    this.problem = problem;
  }
}

/**
 * `services`: the API calls. `memory`: { save({ userId, subjectId, name }), clear(userId, subjectId) }, so a reload in the
 * middle finds the course that was already created.
 */
export function createSetupRunner(services, { memory, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  let state = IDLE;
  let run = null;
  const listeners = new Set();

  const set = (changes) => {
    state = changes === IDLE ? IDLE : { ...state, ...changes };
    listeners.forEach((listener) => listener());
  };

  async function createCourse(current) {
    if (current.subjectId) return;
    set({ step: 'course' });
    const courses = await services.listSubjects();
    // The answer to an earlier try may have been lost although the course was created.
    const lost = current.knownIds && courses.find((course) => course.name === current.payload.name && !current.knownIds.has(course.id));
    current.knownIds ??= new Set(courses.map((course) => course.id));
    const subject = lost ?? (await services.createSubject(current.payload));
    current.subjectId = subject.id;
    memory.save({ userId: current.userId, subjectId: subject.id, name: current.name });
    set({ subjectId: subject.id });
  }

  async function sendSlides(current) {
    const open = current.files.filter((item) => !item.done);
    if (!open.length) return;
    set({ step: 'slides', total: current.files.length });
    const known = await services.listMaterials(current.subjectId);
    for (const item of open) {
      set({ number: current.files.indexOf(item) + 1, percent: 0 });
      const same = known.find((material) => !isList(material) && isSameFile(material, item.file));
      let material = same;
      if (!same || same.status === 'failed') {
        if (same) await services.deleteMaterial(same.id);
        [material] = await services.uploadMaterials(current.subjectId, [item.file], { onProgress: (percent) => current === run && set({ percent }) });
        current.added = true;
      }
      item.id = material.id;
      item.done = material.status !== 'failed';
      item.message = item.done ? '' : material.error;
    }
    stopOnUnreadable(current);
  }

  function stopOnUnreadable(current) {
    const files = current.files.filter((item) => !item.done).map((item) => ({ name: item.file.name, message: item.message }));
    if (files.length) throw new Stop({ kind: 'unreadable', files });
  }

  /** Polls until none of the materials is being read (scanned pages, recordings). */
  async function waitForReading(current, ids) {
    for (let failures = 0; ; ) {
      try {
        const materials = (await services.listMaterials(current.subjectId)).filter((material) => ids.includes(material.id));
        failures = 0;
        const waiting = materials.find((material) => material.status === 'processing');
        if (!waiting) return materials;
        set({ step: 'reading', reading: { name: waiting.originalName, audio: waiting.kind === 'audio', done: waiting.ocrInfo?.done ?? 0, total: waiting.ocrInfo?.total ?? 0 } });
      } catch (error) {
        failures += 1;
        if (failures >= MAX_POLL_FAILURES || statusOf(error) === 404) throw error;
      }
      await wait(POLL_MS);
      if (current !== run) return [];
    }
  }

  async function readSlides(current) {
    if (current.read) return;
    const items = current.files.filter((item) => item.id && item.done);
    if (items.length) {
      const materials = await waitForReading(current, items.map((item) => item.id));
      for (const item of items) {
        const material = materials.find((entry) => entry.id === item.id);
        if (material?.status !== 'failed') continue;
        item.done = false;
        item.message = material.error;
      }
      stopOnUnreadable(current);
    }
    current.read = true;
  }

  /** Matching needs the topics of the slides; the job goes on by itself on the server. */
  async function sortTopics(current) {
    if (current.sorted) return;
    for (;;) {
      const { subject, materials, latestJob } = await services.getSubject(current.subjectId);
      const ready = materials.filter((material) => material.status === 'ready' && !isList(material));
      const last = subject.lastGeneratedAt;
      const needed = ready.length > 0 && (current.added || !last || ready.some((material) => new Date(material.createdAt) > new Date(last)));
      if (!needed) break;
      set({ step: 'topics' });
      if (!isBusy(latestJob)) {
        try {
          // A course that has its practice questions already keeps them: only the topics are made again.
          await services.startGeneration(current.subjectId, last ? ['notes'] : undefined);
          break;
        } catch (error) {
          if (statusOf(error) !== 409) throw error;
        }
      } else if (!current.added) break;
      // A job that began before these files does not know them: start ours after it.
      await wait(POLL_MS);
      if (current !== run) return;
    }
    current.sorted = true;
  }

  async function addList(current) {
    const { list } = current;
    if (!list || current.listed) return;
    set({ step: 'list' });
    if (list.file) await addListFile(current, list.file);
    else if (!(current.listTried && (await hasPastedList(current, list.text)))) {
      current.listTried = true;
      await services.addExamQuestions(current.subjectId, list.text);
    }
    current.listed = true;
  }

  /** After a lost answer: was the pasted list stored after all? */
  async function hasPastedList(current, text) {
    const [first] = await services.previewExamQuestions(current.subjectId, text);
    const { examQuestions } = await services.listExamQuestions(current.subjectId);
    return Boolean(first) && examQuestions.some((question) => question.text === first.text);
  }

  async function addListFile(current, file) {
    const known = await services.listMaterials(current.subjectId);
    let material = known.find((entry) => isList(entry) && isSameFile(entry, file));
    if (material?.status === 'failed') {
      await services.deleteMaterial(material.id);
      material = null;
    }
    let found;
    if (material) found = await countFrom(current, material.id);
    else {
      const result = await services.uploadExamQuestionFiles(current.subjectId, [file]);
      [material] = result.materials;
      found = result.examQuestions.length;
    }
    if (material.status === 'processing') {
      // Scanned list: the server takes the questions out of it as soon as its text exists.
      [material] = await waitForReading(current, [material.id]);
      if (current !== run) return;
      set({ step: 'list' });
      for (let check = 0; material?.status === 'ready' && isList(material) && !found && check < LIST_CHECKS; check += 1) {
        if (check) await wait(POLL_MS);
        found = await countFrom(current, material.id);
      }
    }
    if (material?.status === 'failed') throw new Stop({ kind: 'unreadable', files: [{ name: file.name, message: material.error }] });
    if (material && !isList(material)) {
      // The server saw that this is a lecture: notes are made from it too.
      current.added = true;
      current.sorted = false;
      await sortTopics(current);
      return;
    }
    if (!found) {
      if (material) await services.deleteMaterial(material.id); // an empty list is of no use in the course
      throw new Stop({ kind: 'noQuestions', files: [] });
    }
  }

  async function countFrom(current, materialId) {
    const { sources } = await services.listExamQuestions(current.subjectId);
    return sources.find((source) => source.material === materialId)?.count ?? 0;
  }

  /** A new course opens with a question: wait until the server has made the notes and the questions. Never stops the set-up. */
  async function waitForQuestions(current) {
    if (current.subject || current.waited) return;
    set({ step: 'first' });
    try {
      for (let check = 0; check < FIRST_CHECKS; check += 1) {
        const { latestJob } = await services.getSubject(current.subjectId);
        if (current !== run || !isBusy(latestJob)) break;
        await wait(FIRST_POLL_MS);
      }
      const { examQuestions } = await services.listExamQuestions(current.subjectId);
      current.hasQuestions = examQuestions.length > 0;
    } catch {
      current.hasQuestions = false; // the course is there: its own page shows what is wrong
    }
    current.waited = true;
  }

  // `phase` is where the work stands; `step` (what is shown) can differ while a scanned list is being read.
  const STEPS = Object.entries({ course: createCourse, slides: sendSlides, reading: readSlides, topics: sortTopics, list: addList, first: waitForQuestions });

  async function work() {
    const current = run;
    set({ status: 'running', problem: null, error: null });
    try {
      for (const [phase, step] of STEPS) {
        set({ phase });
        await step(current);
        if (current !== run) return;
      }
      memory.clear(current.userId, current.subjectId);
      set({ status: 'done', hasList: Boolean(current.listed), hasQuestions: Boolean(current.hasQuestions) });
      if (!listeners.size) reset();
    } catch (error) {
      if (current !== run) return;
      set({ status: 'failed', problem: error instanceof Stop ? error.problem : null, error: error instanceof Stop ? null : error });
    }
  }

  function reset() {
    run = null;
    set(IDLE);
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size && state.status === 'done') reset(); // the result was seen
      };
    },
    /** `subjectId` for a course that exists, else `payload` ({ name, examDate, language }). `list`: { file } | { text } | null. */
    start({ userId, subjectId = null, payload = null, name, files = [], list = null }) {
      run = { userId, subjectId, subject: subjectId, payload, name, files: files.map((file) => ({ file, done: false })), list };
      state = IDLE;
      set({ userId, subjectId, name, isNew: !subjectId, step: 'course' });
      return work();
    },
    retry: () => work(),
    /** Goes on without what failed: the unreadable files, the topics or the list. */
    skip() {
      if (state.phase === 'list') run.list = null;
      else if (state.phase === 'topics') run.sorted = true;
      else {
        run.files = run.files.filter((item) => item.done);
        if (state.phase === 'reading' && !state.problem) run.read = true;
      }
      return work();
    },
    replaceList(list) {
      run.list = list;
      run.listTried = false;
      return work();
    },
    /** What was entered (the list can be changed after it could not be read). */
    input: () => run && { payload: run.payload, files: run.files.map((item) => item.file), list: run.list },
    reset,
  };
}
