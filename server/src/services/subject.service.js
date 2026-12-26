import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Job, Material, MockExam, Question, StudyPlan, Subject, Topic, User } from '../models/index.js';
import { failLostJobs, isExpired } from '../jobs/lease.js';
import { ApiError } from '../utils/ApiError.js';
import { Flashcard, FlashcardDeck, FlashcardReview } from '../models/index.js';
import { PlanProgress, QuestionAttempt } from '../models/index.js';
import { ExamQuestion } from '../models/index.js';
import { StudySession } from '../models/index.js';
import { TopicNote } from '../models/index.js';
import { CalendarFeed } from '../models/index.js'; // R3-A
import { AiEnhancement, TopicTranslation } from '../models/index.js'; // R3-C
import { RecallAttempt, SharedList, SubjectCover, UsageEvent } from '../models/index.js';
import { detachSubjectFromSets } from './groups/cascade.js';
import { cancelOcr } from './ocr.service.js';
import { cancelSubjectEnhancements } from './localAi/enhancement.service.js';
import { removePageImages } from './pageImages.service.js';

const subjectNotFound = () => ApiError.notFound('Subject not found');

/** Loads a subject owned by the user or throws 404 (never reveals other users' subjects). */
export async function getOwnedSubject(userId, subjectId, projection) {
  const subject = await Subject.findOne({ _id: subjectId, owner: userId }, projection);
  if (!subject) throw subjectNotFound();
  return subject;
}

/** Throws 404 unless the subject exists and belongs to the user. Cheaper than loading it. */
export async function assertSubjectOwned(userId, subjectId) {
  if (!(await Subject.exists({ _id: subjectId, owner: userId }))) throw subjectNotFound();
}

const countBySubject = async (Model, ownerId) => {
  const rows = await Model.aggregate([
    { $match: { owner: ownerId } },
    { $group: { _id: '$subject', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

export async function listSubjects(userId) {
  const ownerId = new mongoose.Types.ObjectId(String(userId));
  const [subjects, materialCounts, topicCounts, questionCounts] = await Promise.all([
    Subject.find({ owner: userId }).sort({ createdAt: -1 }),
    countBySubject(Material, ownerId),
    countBySubject(Topic, ownerId),
    countBySubject(Question, ownerId),
  ]);
  return subjects.map((subject) => {
    const id = String(subject._id);
    return {
      ...subject.toJSON(),
      materialCount: materialCounts.get(id) ?? 0,
      topicCount: topicCounts.get(id) ?? 0,
      questionCount: questionCounts.get(id) ?? 0,
    };
  });
}

export async function createSubject(userId, { name, description, examDate, language }) {
  // Always confirm the account still exists right before inserting (a valid access token can
  // outlive a deleted account by up to its TTL), so no subject is created for a deleted user.
  const user = await User.findById(userId, { preferredLanguage: 1 }).lean();
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if ((await Subject.countDocuments({ owner: userId })) >= env.MAX_SUBJECTS_PER_USER) {
    throw ApiError.conflict(`You can have up to ${env.MAX_SUBJECTS_PER_USER} subjects. Delete one first.`, 'SUBJECT_LIMIT_REACHED');
  }
  const explanationLanguage = language || user.preferredLanguage || 'en';
  return Subject.create({
    owner: userId,
    name,
    description: description ?? '',
    examDate: examDate ?? null,
    language: explanationLanguage,
  });
}

export async function getSubjectDetails(userId, subjectId) {
  const subject = await getOwnedSubject(userId, subjectId);
  const scope = { owner: userId, subject: subject._id };
  const [materials, topicCount, questionCount, mockExamCount, bestMock, latestJob] = await Promise.all([
    Material.find(scope).sort({ createdAt: 1 }),
    Topic.countDocuments(scope),
    Question.countDocuments(scope),
    MockExam.countDocuments(scope),
    MockExam.findOne({ ...scope, status: 'completed' }, { totalScore: 1 }).sort({ totalScore: -1 }),
    Job.findOne(scope).sort({ createdAt: -1 }),
  ]);
  // Work that a server left behind is not shown as going on for ever.
  if (latestJob?.status === 'running' && isExpired(latestJob)) {
    await failLostJobs({ _id: latestJob._id });
    return getSubjectDetails(userId, subjectId);
  }
  return {
    subject,
    materials,
    stats: { topicCount, questionCount, mockExamCount, bestScore: bestMock?.totalScore ?? null },
    latestJob: latestJob ?? null,
  };
}

export async function updateSubject(userId, subjectId, changes) {
  const subject = await Subject.findOneAndUpdate(
    { _id: subjectId, owner: userId },
    { $set: changes },
    { returnDocument: 'after', runValidators: true },
  );
  if (!subject) throw subjectNotFound();
  if (changes.cover) await SubjectCover.deleteOne({ subject: subjectId, owner: userId });
  return subject;
}

/** Deletes a subject and everything generated from it. */
export async function deleteSubject(userId, subjectId) {
  const subject = await Subject.findOneAndDelete({ _id: subjectId, owner: userId });
  if (!subject) throw subjectNotFound();
  cancelOcr({ subjectId: subject._id });
  cancelSubjectEnhancements(subject._id);
  const scope = { owner: userId, subject: subject._id };
  await Job.deleteMany(scope);
  await removePageImages(await Material.distinct('_id', scope));
  await Promise.all([
    Material.deleteMany(scope),
    Topic.deleteMany(scope),
    Question.deleteMany(scope),
    MockExam.deleteMany(scope),
    StudyPlan.deleteMany(scope),
    Flashcard.deleteMany(scope),
    FlashcardReview.deleteMany(scope),
    FlashcardDeck.deleteMany(scope),
    QuestionAttempt.deleteMany(scope),
    PlanProgress.deleteMany(scope),
    ExamQuestion.deleteMany(scope),
    RecallAttempt.deleteMany(scope),
    SharedList.deleteMany(scope),
    SubjectCover.deleteMany(scope),
    // The counted milestones stay, without the course they belonged to.
    UsageEvent.updateMany({ owner: userId, 'meta.subject': String(subject._id) }, { $unset: { meta: 1 } }),
    StudySession.deleteMany(scope),
    TopicNote.deleteMany(scope),
    CalendarFeed.deleteMany(scope), // R3-A: subscription link of this subject
    TopicTranslation.deleteMany(scope), // R3-C: local-AI translations / simple explanations
    AiEnhancement.deleteMany(scope), // R3-C: local-AI run status
    detachSubjectFromSets(subject._id),
  ]);
}
