/**
 * Made-up questions with answers a teacher would find good (7-10 points), partial (3-7), wrong (0-4: the right words
 * with the meaning turned round, or another concept) and vague (0-3). `held` questions were not used for tuning.
 */
export const RANGES = { good: [7, 10], partial: [3, 7], wrong: [0, 4], vague: [0, 3] };

export const QUESTIONS = [
  {
    prompt: 'Explain the main ideas of the resource-based view.',
    modelAnswer: 'The resource-based view explains differences in firm performance through the internal resources and capabilities of the firm. Resources give a sustained competitive advantage when they are valuable, rare, difficult to imitate and when the firm is organised to use them. It is an inside-out approach, in contrast to industry analysis, which starts from the market.',
    good: ['Some companies do better than others because of what they own and can do themselves, not because of the market they are in. If these assets create value, few rivals have them, they are hard to copy and the company is set up to exploit them, it stays ahead for a long time.', 'The theory looks inside the company first. Unique assets and skills that competitors cannot easily reproduce are the source of long-lasting success, so it is the opposite of starting with the industry.'],
    partial: ['It says that the resources of a company are important for its success, especially when they are rare.'],
    wrong: ['The view says that performance depends only on the structure of the industry, and that internal resources do not matter because every firm has the same ones.', 'It means a company should buy resources as cheaply as possible and keep its stock low to save costs.'],
    vague: ['It is an important theory about companies and it helps managers a lot in their work.'],
  },
  {
    prompt: 'What does the two-factor theory of Herzberg say?',
    modelAnswer: 'Herzberg separates hygiene factors from motivators. Hygiene factors such as salary, company policy and working conditions prevent dissatisfaction but do not motivate. Motivators such as achievement, recognition, responsibility and the work itself create satisfaction and motivation.',
    good: ['Pay, rules and the workplace only stop people from being unhappy; fixing them does not make anybody work harder. What really drives people is success in the job, being appreciated and having something to be responsible for.', 'There are two groups. Things around the job, like wages and conditions, cause unhappiness when they are bad but no motivation when they are good. Things in the job itself, like praise and achievement, motivate.'],
    partial: ['Herzberg says that salary and working conditions are hygiene factors.'],
    wrong: ['Herzberg says salary is the strongest motivator, and recognition and achievement only prevent dissatisfaction.', 'People first satisfy basic needs such as food, then safety, then social needs, then esteem and at last self-actualisation.'],
    vague: ['The theory is about motivation of people at work and has two different factors.'],
  },
  {
    prompt: 'Why do prices rise when demand grows faster than supply?',
    modelAnswer: 'When demand grows faster than supply, buyers compete for a limited quantity of goods. Sellers can raise the price without losing all customers. The higher price reduces the quantity demanded and encourages producers to supply more until a new equilibrium is reached.',
    good: ['More people want the product than there are pieces of it, so they outbid each other and shops can charge more. Being more expensive, it attracts fewer purchasers and makes factories produce more, until both sides balance again.'],
    partial: ['Because there are many buyers and not enough goods, so sellers ask for more money.'],
    wrong: ['Because when many people want a product the producers lower the price to sell more, and supply then falls until nobody buys.', 'Prices rise because the government prints too much money and raises taxes.'],
    vague: ['Prices rise because the market changes and this is how the economy works.'],
  },
  {
    prompt: 'Describe how photosynthesis works.',
    modelAnswer: 'In photosynthesis plants use light energy to turn carbon dioxide and water into glucose and oxygen. Chlorophyll in the chloroplasts absorbs the light. The light reactions produce ATP and NADPH, which the Calvin cycle uses to build sugar.',
    good: ['Green plants catch sunlight with the pigment in their leaves. With this energy they make sugar out of water and CO2 and release oxygen. First the light is stored in energy carriers, then these are used to build the sugar.'],
    partial: ['Plants need light and water to grow and they give us oxygen.'],
    wrong: ['Plants burn glucose with oxygen to get energy, and carbon dioxide and water are left over.', 'Plants take in oxygen and turn it into carbon dioxide with the help of light.'],
    vague: ['It is a process in nature that is very important for plants and all life.'],
  },
  {
    prompt: 'What is confirmation bias and how can it be reduced?',
    modelAnswer: 'Confirmation bias is the tendency to look for, interpret and remember information that supports existing beliefs, while ignoring evidence against them. It can be reduced by actively searching for contrary evidence, asking others to challenge the conclusion and deciding on criteria in advance.',
    good: ['People notice mainly the facts that agree with what they already think and overlook the rest. It helps to look on purpose for facts that speak against your opinion, to let somebody criticise it and to fix beforehand how you will judge.'],
    partial: ['It means that people only see information that fits their opinion.'],
    wrong: ['Confirmation bias means that people change their opinion too quickly when they see new evidence, so they should trust their first belief.', 'It is the tendency to judge the probability of events by how easily examples come to mind.'],
    vague: ['It is a mistake in thinking which everybody makes and which we should avoid.'],
  },
  {
    held: true,
    prompt: 'What are economies of scale?',
    modelAnswer: 'Economies of scale mean that the average cost per unit falls when the volume of production grows. Fixed costs are spread over more units, larger orders give better purchasing prices and workers specialise. Beyond a certain size coordination problems can raise the costs again.',
    good: ['Making more of something makes each piece cheaper, because rent and machines are shared by more pieces, suppliers give discounts and people become experts in one task. If a company gets too big, it becomes hard to manage and costs go up.'],
    partial: ['A big company can produce cheaper than a small one because it buys more.'],
    wrong: ['Economies of scale mean that the cost of each unit rises when production grows, because fixed costs become larger.', 'It means that a company offers many different products that share the same brand.'],
    vague: ['It is an economic term that is about the size of companies and their economy.'],
  },
  {
    held: true,
    prompt: 'Explain how vaccines protect against diseases.',
    modelAnswer: 'A vaccine shows the immune system a harmless form or part of a pathogen. The body produces antibodies and memory cells. When the real pathogen arrives later, the memory cells react quickly and stop the infection before the person becomes ill.',
    good: ['You are given a weakened germ or a piece of it that cannot make you sick. Your body learns to fight it and remembers how. If you meet the true germ afterwards, your defence is fast enough that you do not fall ill.'],
    partial: ['The body makes antibodies after the vaccine.'],
    wrong: ['A vaccine kills the bacteria that are already in the body, so it is taken when a person is ill.', 'Vaccines weaken the immune system so that it does not react to the pathogen.'],
    vague: ['Vaccines are medicine from the doctor and they are good for the health of people.'],
  },
  {
    held: true,
    prompt: 'Describe the difference between a leader and a manager according to Kotter.',
    modelAnswer: 'According to Kotter, management is about coping with complexity: planning, budgeting, organising and controlling. Leadership is about coping with change: setting a direction, aligning people and motivating them. Organisations need both.',
    good: ['Running things in an orderly way, with plans, budgets and checks, is the job of the first role. The other gives people a vision, gets them behind it and inspires them when things have to become different. A company cannot do without either of them.', 'Managers keep a complicated organisation under control with plans and budgets. Leaders show where to go in times of change and win people for it. Both are necessary.'],
    partial: ['Managers plan and control, leaders motivate.'],
    wrong: ['Leaders make the budgets and control the work, while managers create the vision and motivate people for change.', 'There is no difference, because management and leadership are the same and a company needs only one of them.'],
    vague: ['A leader and a manager are different and both work with people in a company.'],
  },
  {
    held: true,
    prompt: 'What is a primary key in a relational database, and why is it needed?',
    modelAnswer: 'A primary key is a column or a combination of columns that identifies each row of a table uniquely. Its value cannot be empty or repeated. Other tables refer to it with foreign keys, which connects the data and keeps it consistent.',
    good: ['It is a field whose value is different for every record, so that you can always find exactly one of them. It must always be filled in. Links between tables are built on it, so the information stays correct.'],
    partial: ['It is a unique number for every row.'],
    wrong: ['A primary key is a password that protects the table, so only administrators can open the rows.', 'A primary key can be empty and may be the same in many rows, and it is used to sort the table.'],
    vague: ['It is a very important part of a database and every table should have one.'],
  },
  {
    held: true,
    prompt: 'Why did the Roman Republic turn into an empire?',
    modelAnswer: 'The institutions of the Republic were made for a city and could not govern a large territory. Generals gained loyal armies and used them in civil wars. Social inequality weakened the support for the Senate. After his victory Augustus kept the republican forms but held the power alone.',
    good: ['A system built for one town was too weak for so many lands. Soldiers followed their commanders instead of the state, and these fought each other. The gap between rich and poor made people lose trust in the senators. In the end one winner ruled by himself, although it still looked like the old order.'],
    partial: ['There were civil wars between generals and then Augustus became the ruler.'],
    wrong: ['The Senate became so strong that it forbade the generals to have armies, and the people chose an emperor in free elections.', 'The empire fell because barbarian tribes crossed the borders and the last emperor was removed.'],
    vague: ['It was a long historical process with many reasons and many important people.'],
  },
];

export const cases = QUESTIONS.flatMap((q) => Object.keys(RANGES).flatMap((kind) => q[kind].map((answer) => ({ question: q, kind, answer, held: Boolean(q.held) }))));
