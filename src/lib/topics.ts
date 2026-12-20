import { DECISION_TOPICS, type DecisionTopic, type ReviewItem } from '../types/review.ts';

export const BLOCKER_TOPICS: DecisionTopic[] = [
  'pages',
  'features',
  'timeline',
  'budget',
  'definition of done',
];

const BLOCKER_SET = new Set<DecisionTopic>(BLOCKER_TOPICS);

export const DISPLAY_TOPIC_NAMES: Record<DecisionTopic, string> = {
  goal: 'Goal',
  audience: 'Audience',
  pages: 'Pages',
  features: 'Features',
  content: 'Content',
  assets: 'Images and files',
  timeline: 'Deadline',
  budget: 'Budget',
  hosting: 'Hosting and domain',
  maintenance: 'Maintenance',
  approval: 'Approval process',
  'definition of done': 'Definition of done',
};

export const WHY_IT_MATTERS: Record<DecisionTopic, string> = {
  goal: 'Without a goal, nobody can judge whether the site worked.',
  audience: 'Audience decides tone, layout and which features matter.',
  pages: 'Page count is the biggest driver of design and build effort.',
  features: 'Each feature, such as forms, payments or accounts, adds build and testing time.',
  content: 'Missing text is the most common cause of delays.',
  assets: 'Photos, logos and brand files must come from someone, and early.',
  timeline: 'A date turns a vague wish into a schedule you can accept or refuse.',
  budget: 'A budget range shows what is realistic before you spend time on a proposal.',
  hosting: 'Hosting and domain ownership affect cost and who holds the keys after launch.',
  maintenance: 'Updates after launch are separate work unless agreed.',
  approval: 'Who signs off, and how many feedback rounds, stops endless revisions.',
  'definition of done': 'A written finish line is what stops extra requests after delivery.',
};

export type TopicState = 'settled' | 'vague' | 'missing';

export interface TopicDecision {
  topic: DecisionTopic;
  name: string;
  state: TopicState;
  stateLabel: 'Settled' | 'Vague' | 'Not mentioned';
  isBlocker: boolean;
}

export function isBlockerTopic(topic: DecisionTopic): boolean {
  return BLOCKER_SET.has(topic);
}

export function computeTopicDecisions(items: ReviewItem[]): TopicDecision[] {
  return DECISION_TOPICS.map((topic) => {
    const related = items.filter((item) => item.topic === topic);
    const hasUnclear = related.some((item) => item.status === 'unclear');
    const hasConfirmed = related.some((item) => item.status === 'confirmed');
    const state: TopicState = hasUnclear ? 'vague' : hasConfirmed ? 'settled' : 'missing';
    const stateLabel =
      state === 'settled' ? 'Settled' : state === 'vague' ? 'Vague' : 'Not mentioned';
    return {
      topic,
      name: DISPLAY_TOPIC_NAMES[topic],
      state,
      stateLabel,
      isBlocker: isBlockerTopic(topic),
    };
  });
}

export interface VerdictSummary {
  blockerCount: number;
  headline: string;
  support: string;
  statsLine: string;
  ctaLabel: string;
  ctaMode: 'blockers' | 'vague';
  settledCount: number;
  vagueCount: number;
  missingCount: number;
}

export function computeVerdict(decisions: TopicDecision[]): VerdictSummary {
  const settledCount = decisions.filter((d) => d.state === 'settled').length;
  const vagueCount = decisions.filter((d) => d.state === 'vague').length;
  const missingCount = decisions.filter((d) => d.state === 'missing').length;
  const statsLine = `${settledCount} of 12 decisions settled. ${vagueCount} vague. ${missingCount} not mentioned.`;

  const blockers = decisions.filter((d) => d.isBlocker && d.state !== 'settled');
  const blockerCount = blockers.length;
  const names = blockers.map((b) => b.name.toLowerCase());

  if (blockerCount === 0) {
    return {
      blockerCount: 0,
      headline: 'Ready to scope.',
      support: 'Scope, dates and budget are all stated. Check the vague wording before you quote.',
      statsLine,
      ctaLabel: 'Review vague wording',
      ctaMode: 'vague',
      settledCount,
      vagueCount,
      missingCount,
    };
  }

  if (blockerCount <= 2) {
    const noun = blockerCount === 1 ? 'decision' : 'decisions';
    const listText = names.join(' and ');
    return {
      blockerCount,
      headline: 'Nearly ready to quote.',
      support: `${blockerCount} ${noun} still change your price or deadline: ${listText}.`,
      statsLine,
      ctaLabel: 'Show what blocks a quote',
      ctaMode: 'blockers',
      settledCount,
      vagueCount,
      missingCount,
    };
  }

  const firstThree = names.slice(0, 3).join(', ');
  const listText =
    blockerCount === 3
      ? `${names[0]}, ${names[1]} and ${names[2]}.`
      : `${firstThree}, and more.`;
  return {
    blockerCount,
    headline: 'Too open to quote yet.',
    support: `${blockerCount} decisions that set your price or deadline were never made: ${listText}`,
    statsLine,
    ctaLabel: 'Show what blocks a quote',
    ctaMode: 'blockers',
    settledCount,
    vagueCount,
    missingCount,
  };
}

/**
 * Normalizes mechanical fallback labels into plain, human wording.
 */
export function humanizeNoteLabel(item: ReviewItem): string {
  const raw = item.label.trim();
  const lower = raw.toLowerCase();
  if (lower === 'project type stated') return 'A project type is requested';
  if (lower === 'website' && item.status === 'confirmed') return 'A website is requested';
  if (lower === 'site' && item.status === 'confirmed') return 'A website is requested';
  if (lower === 'bakery' && item.status === 'confirmed') return 'This site is for a bakery';
  if (lower === 'menu page' && item.status === 'confirmed') return 'A menu page is requested';
  if (lower === 'contact form' && item.status === 'confirmed') return 'A contact form is requested';
  if (lower === 'landing page' && item.status === 'confirmed') return 'A landing page is requested';
  if (lower === 'create accounts' && item.status === 'confirmed') return 'Customers can create accounts';
  if (lower === 'pay online' && item.status === 'confirmed') return 'Customers can pay online';
  if (lower === 'chat with support' && item.status === 'confirmed') return 'Customers can chat with support';
  if (lower === 'send photos' || lower === 'photos') return 'Client will send photos';
  if (item.status === 'missing') return DISPLAY_TOPIC_NAMES[item.topic] ?? raw;
  return raw;
}
