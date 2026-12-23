import { Job, Material, MockExam, Question, StudyPlan, Subject, Topic, User } from '../models/index.js';
import { Flashcard, FlashcardDeck, FlashcardReview } from '../models/index.js';
import { PlanProgress, QuestionAttempt } from '../models/index.js';
import { ExamQuestion } from '../models/index.js';
import { StudySession } from '../models/index.js';
import { TopicNote } from '../models/index.js';
import { UserActivityDay } from '../models/index.js';
import { MailOutbox } from '../models/index.js'; // R3-B
import { CalendarFeed } from '../models/index.js'; // R3-A
import { AiEnhancement, TopicTranslation } from '../models/index.js'; // R3-C
import { DeletedAccount, PushSubscription, RecallAttempt, SharedList, SubjectCover, UsageEvent } from '../models/index.js';
import { flushMail } from './mail/index.js';
import { revokeAccessTokens } from './access.service.js';
import { cancelOcr } from './ocr.service.js';
import { cancelOwnerEnhancements } from './localAi/enhancement.service.js';
import { removePageImages } from './pageImages.service.js';
import { removeUserFromGroups } from './groups/group.service.js';
import { anonymizeAuditTarget } from './admin/admin.service.js';

/** Deletes every document owned by a user, then the user. */
export async function deleteAccount(userId) {
  // First of all, so that a restored backup can never bring the account back (backup.service.js).
  await DeletedAccount.updateOne({ _id: userId }, { $set: { deletedAt: new Date() } }, { upsert: true });
  // Still-valid access tokens must not create new documents for the deleted account.
  revokeAccessTokens(userId);
  cancelOcr({ ownerId: userId });
  cancelOwnerEnhancements(userId);
  // R3-B: let queued emails (e.g. the registration confirmation) land before their cleanup below.
  await flushMail();
  // Jobs first so an in-flight generation sees its job disappear as early as possible.
  await Job.deleteMany({ owner: userId });
  // W3 (#13/#14): owned groups go to the oldest member (or are deleted when empty); memberships,
  // practice runs, quiz answers and shared sets are removed; audit entries lose the email.
  await removeUserFromGroups(userId);
  await anonymizeAuditTarget(userId);
  await removePageImages(await Material.distinct('_id', { owner: userId }));
  await Promise.all([
    Material.deleteMany({ owner: userId }),
    Topic.deleteMany({ owner: userId }),
    Question.deleteMany({ owner: userId }),
    MockExam.deleteMany({ owner: userId }),
    StudyPlan.deleteMany({ owner: userId }),
    Flashcard.deleteMany({ owner: userId }),
    FlashcardReview.deleteMany({ owner: userId }),
    FlashcardDeck.deleteMany({ owner: userId }),
    QuestionAttempt.deleteMany({ owner: userId }),
    PlanProgress.deleteMany({ owner: userId }),
    ExamQuestion.deleteMany({ owner: userId }),
    RecallAttempt.deleteMany({ owner: userId }),
    SharedList.deleteMany({ owner: userId }),
    SubjectCover.deleteMany({ owner: userId }),
    UsageEvent.deleteMany({ owner: userId }),
    PushSubscription.deleteMany({ owner: userId }),
    StudySession.deleteMany({ owner: userId }),
    TopicNote.deleteMany({ owner: userId }),
    CalendarFeed.deleteMany({ owner: userId }), // R3-A: calendar subscription links
    TopicTranslation.deleteMany({ owner: userId }), // R3-C: local-AI translations
    AiEnhancement.deleteMany({ owner: userId }), // R3-C: local-AI run status
    UserActivityDay.deleteMany({ user: userId }),
    MailOutbox.deleteMany({ user: userId }), // R3-B: dev outbox emails of the account
  ]);
  await Subject.deleteMany({ owner: userId });
  await User.deleteOne({ _id: userId });
}
