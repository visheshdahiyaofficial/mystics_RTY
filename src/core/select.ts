import type { GameEvent, Memory, NpcPersona, ReactionId } from './types';
import type { SanitizedPlayer } from './guardrails';

export interface Selection {
  reaction: ReactionId;
  /** Why this reaction was picked — goes into the trace. */
  reasons: string[];
  /** Extra context for the line writer, e.g. the stranger first impression. */
  context: string[];
}

const WEAPON = /(sword|axe|bow|crossbow|trident|dagger|spear|mace|gun|knife)/i;
const RARE = /(diamond|netherite|elytra|totem|dragon|enchanted|legendary|crown|relic)/i;

/**
 * Harm done to people/NPCs (not monsters). `kills` is general combat experience:
 * in Minecraft it is mostly mob kills, and slaying zombies doesn't make you notorious.
 */
export function notoriety(p: SanitizedPlayer): number {
  const s = p.stats;
  return (s.playerKills ?? 0) + (s.villagersKilled ?? 0) * 3 + (s.villagersHit ?? 0);
}

/** How dangerous the player looks to this NPC, roughly 0..1. Only in-game stats. */
export function threatLevel(p: SanitizedPlayer): number {
  const lvl = Math.min(1, p.level / 40);
  const armor = p.armorTier / 5;
  const weapon = p.heldItem && WEAPON.test(p.heldItem) ? 0.25 : 0;
  const experience = Math.min(1, (p.stats.kills ?? 0) / 500) * 0.1;
  const infamy = Math.min(1, notoriety(p) / 10) * 0.25 + (p.reputation < -30 ? 0.2 : 0);
  return Math.min(1, lvl * 0.3 + armor * 0.25 + weapon + experience + infamy);
}

/** First impression from visible stats and history. */
export function strangerImpression(p: SanitizedPlayer): string {
  const t = threatLevel(p);
  const parts: string[] = [];
  if (t > 0.6) parts.push('looks dangerous (high level / heavy gear / armed)');
  else if (t < 0.2) parts.push('looks inexperienced and harmless');
  else parts.push('looks like a capable adventurer');
  if (p.reputation > 40) parts.push('has a good reputation in these parts');
  if (p.reputation < -30) parts.push('has a bad reputation in these parts');
  if ((p.stats.villagersKilled ?? 0) > 0) parts.push('is known to have killed villagers');
  else if ((p.stats.villagersHit ?? 0) > 0) parts.push('is known to have attacked villagers');
  if ((p.stats.playerKills ?? 0) > 0) parts.push('has killed other adventurers');
  if ((p.stats.kills ?? 0) >= 200) parts.push('is a seasoned monster hunter');
  if ((p.stats.questsDone ?? 0) >= 5) parts.push('is known for finishing many quests');
  if ((p.stats.trades ?? 0) >= 10) parts.push('is a well-known trader');
  if (p.healthPct < 35) parts.push('is visibly wounded');
  if (p.heldItem && RARE.test(p.heldItem)) parts.push(`is carrying something rare (${p.heldItem})`);
  return parts.join('; ');
}

/** If the preferred reaction is disabled for this NPC, walk a sensible chain. */
const FALLBACK: Record<ReactionId, ReactionId[]> = {
  defensive: ['fearful', 'offensive', 'suspicious'],
  fearful: ['defensive', 'suspicious'],
  offensive: ['suspicious', 'rival', 'defensive'],
  rival: ['offensive', 'suspicious'],
  suspicious: ['stranger', 'recognition'],
  grateful: ['friendly', 'recognition'],
  friendly: ['recognition', 'grateful'],
  recognition: ['friendly', 'stranger'],
  curious: ['stranger', 'recognition'],
  trade: ['friendly', 'recognition'],
  farewell: ['recognition', 'friendly'],
  stranger: ['curious', 'suspicious'],
};

function resolveEnabled(npc: NpcPersona, wanted: ReactionId, reasons: string[]): ReactionId {
  if (npc.enabledReactions.includes(wanted)) return wanted;
  for (const alt of FALLBACK[wanted]) {
    if (npc.enabledReactions.includes(alt)) {
      reasons.push(`${wanted} is disabled for this NPC, using ${alt}`);
      return alt;
    }
  }
  reasons.push(`${wanted} is disabled, using first enabled reaction`);
  return npc.enabledReactions[0];
}

/**
 * Deterministic reaction picker. No LLM, no identity: same stats + memory + event
 * always give the same reaction.
 */
export function selectReaction(
  npc: NpcPersona,
  player: SanitizedPlayer,
  memory: Memory | null,
  event: GameEvent,
): Selection {
  const reasons: string[] = [];
  const context: string[] = [];
  const m = memory;
  const known = !!m && m.interactions > 0;
  const threat = threatLevel(player);
  const { bravery } = npc.traits;
  const outmatched = threat > bravery * 0.8 + 0.1;
  let wanted: ReactionId;

  switch (event.type) {
    case 'leave':
      wanted = 'farewell';
      reasons.push('player is leaving');
      break;
    case 'hit':
      if (outmatched) {
        wanted = 'defensive';
        reasons.push(`hit by a player who outmatches it (threat ${threat.toFixed(2)} vs bravery ${bravery})`);
      } else {
        wanted = 'offensive';
        reasons.push('player hit the NPC');
      }
      break;
    case 'insult':
    case 'steal':
      if (bravery > 0.7 && threat < 0.4) {
        wanted = 'rival';
        reasons.push(`brave NPC (bravery ${bravery}) stands up to a weak offender`);
      } else {
        wanted = 'offensive';
        reasons.push(`player ${event.type === 'steal' ? 'stole from' : 'insulted'} the NPC`);
      }
      break;
    case 'threaten':
      if (bravery > 0.75 && threat < 0.5) {
        wanted = 'rival';
        reasons.push('threat from a weaker player does not scare a brave NPC');
      } else {
        wanted = 'defensive';
        reasons.push('player is threatening the NPC');
      }
      break;
    case 'gift':
    case 'help':
      wanted = 'grateful';
      reasons.push(`player ${event.type === 'gift' ? 'gave a gift' : 'helped'}`);
      break;
    case 'trade':
      if (m && m.trust < -30) {
        wanted = 'suspicious';
        reasons.push(`trust is low (${m.trust}), NPC is wary of trading`);
      } else {
        wanted = 'trade';
        reasons.push('player wants to trade');
      }
      break;
    default: {
      // approach / talk
      if (!known) {
        wanted = 'stranger';
        reasons.push('NPC has never met this player');
        const impression = strangerImpression(player);
        context.push(`First impression: the player ${impression}.`);
        if (player.reputation < -30 || (player.stats.villagersKilled ?? 0) > 0 || (player.stats.villagersHit ?? 0) > 2) {
          wanted = 'suspicious';
          reasons.push('stranger with a bad reputation');
        } else if (threat > 0.75 && bravery < 0.4) {
          wanted = 'fearful';
          reasons.push('timid NPC meets a very dangerous-looking stranger');
        }
      } else if (m!.fear > 30) {
        wanted = 'fearful';
        reasons.push(`fear is high (${m!.fear})`);
      } else if (m!.trust < -15) {
        wanted = bravery > 0.6 && m!.respect < -15 ? 'rival' : 'suspicious';
        reasons.push(`trust is low (${m!.trust})`);
      } else if (m!.trust > 40) {
        wanted = 'friendly';
        reasons.push(`trust is high (${m!.trust})`);
      } else if (m!.trust >= 0 && player.heldItem && RARE.test(player.heldItem)) {
        wanted = 'curious';
        reasons.push(`player is holding something rare (${player.heldItem})`);
      } else if (m!.interactions >= 2) {
        wanted = 'recognition';
        reasons.push(`NPC remembers ${m!.interactions} earlier meetings`);
      } else {
        wanted = 'curious';
        reasons.push('second meeting, NPC wants to know more');
      }
    }
  }

  if (m && m.interactions > 0) {
    context.push(
      `Memory of this player: trust ${m.trust}, fear ${m.fear}, respect ${m.respect}, ${m.interactions} earlier interactions; recent: ${m.lastEvents
        .slice(-3)
        .map((e) => `${e.type}->${e.reaction}`)
        .join(', ') || 'none'}.`,
    );
  }

  const reaction = resolveEnabled(npc, wanted, reasons);
  return { reaction, reasons, context };
}
