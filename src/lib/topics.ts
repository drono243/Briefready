import {
  DECISION_TOPICS,
  type DecisionTopic,
  type ReviewConflict,
  type ReviewItem,
} from '../types/review.ts';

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
  stateLabel: 'Confirmed' | 'Unclear' | 'Missing' | 'Conflict';
  isBlocker: boolean;
  hasConflict?: boolean;
}

export function isBlockerTopic(topic: DecisionTopic): boolean {
  return BLOCKER_SET.has(topic);
}

export function computeTopicDecisions(
  items: ReviewItem[],
  conflicts?: ReviewConflict[]
): TopicDecision[] {
  const openConflictTopics = new Set<DecisionTopic>(
    (conflicts ?? []).filter((c) => c.status === 'open').map((c) => c.topic)
  );

  return DECISION_TOPICS.map((topic) => {
    const related = items.filter((item) => item.topic === topic);
    const hasConflict = openConflictTopics.has(topic);
    const hasUnclear = related.some((item) => item.status === 'unclear');
    const hasConfirmed = related.some((item) => item.status === 'confirmed');
    const state: TopicState = hasConflict
      ? 'vague'
      : hasUnclear
        ? 'vague'
        : hasConfirmed
          ? 'settled'
          : 'missing';
    const stateLabel: TopicDecision['stateLabel'] = hasConflict
      ? 'Conflict'
      : state === 'settled'
        ? 'Confirmed'
        : state === 'vague'
          ? 'Unclear'
          : 'Missing';
    return {
      topic,
      name: DISPLAY_TOPIC_NAMES[topic],
      state,
      stateLabel,
      isBlocker: isBlockerTopic(topic),
      hasConflict,
    };
  });
}

export interface VerdictSummary {
  blockerCount: number;
  conflictCount: number;
  headline: string;
  support: string;
  nextStep: string;
  statsLine: string;
  ctaLabel: string;
  ctaMode: 'blockers' | 'vague';
  settledCount: number;
  vagueCount: number;
  missingCount: number;
}

export function computeVerdict(
  decisions: TopicDecision[],
  openConflictCount = 0
): VerdictSummary {
  const settledCount = decisions.filter((d) => d.state === 'settled').length;
  const vagueCount = decisions.filter((d) => d.state === 'vague').length;
  const missingCount = decisions.filter((d) => d.state === 'missing').length;
  const statsLine = `${settledCount} of 12 decisions confirmed. ${vagueCount} unclear. ${missingCount} missing.`;

  const blockers = decisions.filter((d) => d.isBlocker && d.state !== 'settled');
  const blockerCount = blockers.length;
  const names = blockers.map((b) => b.name.toLowerCase());
  const conflictLabel =
    openConflictCount === 1
      ? '1 conflict to settle.'
      : `${openConflictCount} conflicts to settle.`;

  if (blockerCount === 0 && openConflictCount === 0) {
    return {
      blockerCount: 0,
      conflictCount: 0,
      headline: 'Ready to quote.',
      support: 'Pages, features, deadline, budget and finish line are all stated.',
      nextStep:
        vagueCount > 0
          ? 'Check any unclear wording, then lock scope so both sides agree.'
          : 'Open Scope to lock what you agreed before starting work.',
      statsLine,
      ctaLabel: 'Review unclear wording',
      ctaMode: 'vague',
      settledCount,
      vagueCount,
      missingCount,
    };
  }

  if (blockerCount === 0 && openConflictCount > 0) {
    return {
      blockerCount: 0,
      conflictCount: openConflictCount,
      headline: 'Nearly ready to quote.',
      support: `${conflictLabel} Settle the conflicting lines before you quote.`,
      nextStep: 'Copy the questions and ask your client to confirm which line applies.',
      statsLine,
      ctaLabel: 'Show what blocks a quote',
      ctaMode: 'blockers',
      settledCount,
      vagueCount,
      missingCount,
    };
  }

  if (blockerCount <= 2) {
    const noun = blockerCount === 1 ? 'decision' : 'decisions';
    const verb = blockerCount === 1 ? 'changes' : 'change';
    const listText = names.join(' and ');
    const baseSupport = `${blockerCount} ${noun} still ${verb} your price or deadline: ${listText}.`;
    return {
      blockerCount,
      conflictCount: openConflictCount,
      headline: 'Nearly ready to quote.',
      support: openConflictCount > 0 ? `${baseSupport} ${conflictLabel}` : baseSupport,
      nextStep: 'Send the questions below to your client before quoting.',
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
  const baseSupport = `${blockerCount} decisions that set your price or deadline are still missing or unclear: ${listText}`;
  return {
    blockerCount,
    conflictCount: openConflictCount,
    headline: 'Too open to quote yet.',
    support: openConflictCount > 0 ? `${baseSupport} ${conflictLabel}` : baseSupport,
    nextStep: 'Copy the client questions and send them on WhatsApp or email before quoting.',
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
