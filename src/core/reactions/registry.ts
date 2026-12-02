import type { NpcAction, ReactionId } from '../types';

export interface ReactionDef {
  id: ReactionId;
  label: string;
  /** When it fires — shown in UIs and given to the LLM. */
  when: string;
  /** How the NPC should sound. */
  tone: string;
  defaultAction: NpcAction;
  /** Words that must NOT appear in a line of this reaction (tone check). */
  forbidden: string[];
  /** Fallback lines. `{player}` is replaced with the player's name, `{npc}` with the NPC's. */
  templates: string[];
}

const HOSTILE = ['hate', 'idiot', 'fool', 'scum', 'get lost', 'go away'];
const WARM = ['friend', 'welcome', 'lovely', 'glad', 'pleasure'];

export const REACTIONS: Record<ReactionId, ReactionDef> = {
  stranger: {
    id: 'stranger',
    label: 'Stranger',
    when: 'First meeting. The NPC sizes the player up from visible stats: level, gear, health, reputation and known deeds.',
    tone: 'cautious first impression, shaped by how strong, wealthy or notorious the player looks',
    defaultAction: 'none',
    forbidden: ['old friend', 'again'],
    templates: [
      "Haven't seen you around here. What brings you, traveller?",
      'A new face. Keep your manners and we will get along.',
      "Hm. You look like you've walked a long road. Need something?",
    ],
  },
  offensive: {
    id: 'offensive',
    label: 'Offensive',
    when: 'The player offended the NPC: hit, insulted or stole from them.',
    tone: 'offended, indignant, cold; may refuse service or call for help',
    defaultAction: 'refuse_trade',
    forbidden: WARM,
    templates: [
      'How dare you! I will not forget this, {player}.',
      'Keep your hands to yourself. We are done talking.',
      'That was uncalled for. Find someone else to bother.',
    ],
  },
  defensive: {
    id: 'defensive',
    label: 'Defensive',
    when: 'The player scares the NPC or puts them in a difficult spot: threats, weapons drawn, NPC hurt or outmatched.',
    tone: 'tense, guarded, bargaining or backing away; trying to de-escalate',
    defaultAction: 'flee',
    forbidden: WARM,
    templates: [
      'Easy now! Put that away, I want no trouble.',
      "Stay back! I'll give you what you want, just stay back.",
      "Whoa, whoa. Let's talk about this calmly, alright?",
    ],
  },
  friendly: {
    id: 'friendly',
    label: 'Friendly',
    when: 'The NPC trusts the player.',
    tone: 'warm, relaxed, chatty',
    defaultAction: 'none',
    forbidden: HOSTILE,
    templates: [
      'Good to see you, {player}! The kettle is still warm.',
      "Ah, {player}! Always a pleasure. What's the news?",
      'There you are. Pull up a stool, friend.',
    ],
  },
  grateful: {
    id: 'grateful',
    label: 'Grateful',
    when: 'The player gave a gift or helped the NPC.',
    tone: 'thankful, touched, eager to return the favour',
    defaultAction: 'discount',
    forbidden: HOSTILE,
    templates: [
      'For me? Thank you, {player}. I owe you one.',
      "That's very kind. Next trade is on better terms, I promise.",
      "You didn't have to do that. I won't forget it.",
    ],
  },
  suspicious: {
    id: 'suspicious',
    label: 'Suspicious',
    when: 'Low trust or a notorious history (many kills, low reputation, past theft).',
    tone: 'wary, short answers, watching the player closely',
    defaultAction: 'none',
    forbidden: WARM,
    templates: [
      "I know your kind. I'm watching you.",
      'Say what you need and move along.',
      "Hm. Word travels, {player}. I've heard things about you.",
    ],
  },
  fearful: {
    id: 'fearful',
    label: 'Fearful',
    when: 'The NPC is afraid of the player because of past harm or overwhelming strength.',
    tone: 'frightened, stammering, submissive',
    defaultAction: 'flee',
    forbidden: ['fool', 'idiot', 'scum'],
    templates: [
      "P-please, I don't want any trouble.",
      "Y-you again... I'll do whatever you ask.",
      "Don't hurt me, I've done nothing to you!",
    ],
  },
  trade: {
    id: 'trade',
    label: 'Trade',
    when: 'The player wants to trade.',
    tone: 'business-like; greed and trust decide how generous',
    defaultAction: 'none',
    forbidden: [],
    templates: [
      "Let's see what you've got. Fair prices, mostly.",
      'Business it is. Coin first, goods after.',
      'For you? I can probably work something out.',
    ],
  },
  rival: {
    id: 'rival',
    label: 'Rival',
    when: 'A brave NPC who does not respect the player stands up to them.',
    tone: 'competitive, defiant, needling but not cruel',
    defaultAction: 'none',
    forbidden: WARM,
    templates: [
      "You don't scare me, {player}.",
      'Big talk. Let us see you back it up.',
      "Hah. I've seen tougher than you before breakfast.",
    ],
  },
  curious: {
    id: 'curious',
    label: 'Curious',
    when: 'Something about the player stands out: unusual item, big level gap, sudden rise in reputation.',
    tone: 'intrigued, asking questions',
    defaultAction: 'none',
    forbidden: [],
    templates: [
      "Now that's something you don't see every day. Where'd you get it?",
      "You've changed since I last saw you. What happened?",
      'Tell me, how does someone like you end up out here?',
    ],
  },
  farewell: {
    id: 'farewell',
    label: 'Farewell',
    when: 'The player is leaving.',
    tone: 'goodbye matching current trust: warm, curt or relieved',
    defaultAction: 'none',
    forbidden: [],
    templates: ['Safe travels.', 'Until next time, {player}.', 'Off you go, then.'],
  },
  recognition: {
    id: 'recognition',
    label: 'Recognition',
    when: 'A returning player the NPC remembers well, neither loved nor feared.',
    tone: 'familiar, references past meetings',
    defaultAction: 'none',
    forbidden: [],
    templates: [
      "Ah, it's you again, {player}.",
      'Back so soon? I remember you.',
      "{player}. Thought I'd be seeing you again.",
    ],
  },
};

export function listReactions(): ReactionDef[] {
  return Object.values(REACTIONS);
}
