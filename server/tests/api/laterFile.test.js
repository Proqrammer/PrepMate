/** A file added after the first study pack: the notes are made again, and nothing the student did is lost. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

const PRICING = `Pricing strategy

Price skimming
Price skimming is a strategy in which a company sets a high initial price for a new product and lowers it over time. It works when early buyers value novelty and competitors cannot enter the market quickly.

Penetration pricing
Penetration pricing is a strategy in which a company sets a low initial price to win a large market share quickly. It works when demand is sensitive to price and unit costs fall as volume grows.

Price elasticity
Price elasticity is the degree to which demand for a product changes when its price changes. When demand is elastic, a small rise in price causes a large fall in the quantity sold.
`;

describe('a file added later', { skip }, () => {
  let app;
  let request;
  let models;
  let user;
  let url;
  const get = async (path) => (await request(app).get(`/api/v1${path}`).set('Authorization', user.auth).expect(200)).body;
  const generate = async (body) => {
    const { job } = (await request(app).post(`/api/v1${url}/generate`).set('Authorization', user.auth).send(body).expect(202)).body;
    for (;;) {
      const now = (await get(`/jobs/${job.id}`)).job;
      if (now.status === 'completed') return now;
      assert.notEqual(now.status, 'failed', now.error);
      await sleep(100);
    }
  };
  const upload = (...file) => request(app).post(`/api/v1${url}/materials`).set('Authorization', user.auth).attach('files', ...file).expect(201);
  const ids = (list) => list.map((item) => String(item._id)).sort();

  before(async () => {
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    user = await registerUser(request, app);
    const { subject } = (await request(app).post('/api/v1/subjects').set('Authorization', user.auth).send({ name: 'Business' }).expect(201)).body;
    url = `/subjects/${subject.id}`;
    await upload(path.join(FIXTURES_DIR, 'organizational-behaviour.txt'));
    await generate({});
  });
  after(stopTestApp);

  it('keeps questions and ticked tasks, and gives only the new topics questions', async () => {
    const [topics, questions, asked, plan] = await Promise.all([models.Topic.find().lean(), models.Question.find().lean(), models.ExamQuestion.find().lean(), models.StudyPlan.findOne().lean()]);
    const { planVersion } = (await get(`${url}/plan/progress`)).progress;
    const ticked = plan.days[0].tasks[0];
    await models.PlanProgress.create({ owner: user.user.id, subject: plan.subject, planVersion, done: { '0:0': new Date() } });

    await upload(Buffer.from(PRICING), 'Pricing.txt');
    const { result } = await generate({ parts: ['notes'] });

    const [topicsNow, questionsNow, askedNow, planNow] = await Promise.all([models.Topic.find().lean(), models.Question.find().lean(), models.ExamQuestion.find().lean(), models.StudyPlan.findOne().lean()]);
    const titles = topics.map((topic) => topic.title);
    assert.ok(titles.every((title) => topicsNow.some((topic) => topic.title === title)));
    const added = new Set(topicsNow.filter((topic) => !titles.includes(topic.title)).map((topic) => String(topic._id)));
    assert.ok(added.size > 0);

    assert.ok(ids(questions).every((id) => ids(questionsNow).includes(id)), 'no question is lost');
    assert.ok(questionsNow.every((question) => ids(topicsNow).includes(String(question.topic))), 'every question has its topic');
    const newQuestions = questionsNow.filter((question) => !ids(questions).includes(String(question._id)));
    assert.ok(newQuestions.length > 0 && newQuestions.every((question) => added.has(String(question.topic))));
    assert.equal(result.questions, newQuestions.length);

    assert.ok(ids(asked).every((id) => ids(askedNow).includes(id)));
    const newAsked = askedNow.slice(asked.length);
    assert.ok(newAsked.length > 0 && newAsked.every((question) => /pric|elastic/i.test(question.text)), newAsked.map((q) => q.text).join(' | '));

    assert.equal(planNow.days[0].tasks[0], ticked);
    assert.deepEqual(Object.keys((await get(`${url}/plan/progress`)).progress.done), ['0:0']);
    assert.ok(planNow.days.some((day) => day.topics.some((id) => added.has(String(id)))), 'the new topic is in the plan');
  });

  it('adds nothing to a list from the lecturer', async () => {
    await request(app).post(`/api/v1${url}/exam-questions`).set('Authorization', user.auth).send({ text: '1. What is organizational culture?\n2. What is motivation?' }).expect(201);
    const count = await models.ExamQuestion.countDocuments();
    await upload(Buffer.from('Supply chains\n\nSupply chain\nA supply chain is the network of organisations that move a product from raw material to the customer. It works when partners share information about demand and stock early.\n\nBullwhip effect\nThe bullwhip effect is the growth of small changes in demand into large swings in orders further up the chain. It is reduced by sharing sales data.\n'), 'Supply.txt');
    await generate({ parts: ['notes'] });
    assert.equal(await models.ExamQuestion.countDocuments(), count);
  });
});
