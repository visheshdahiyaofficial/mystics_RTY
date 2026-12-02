// Local stand-in for POST /api/npc/react (contract: src/core/types.ts).
// Deterministic, no LLM, no keys. For testing the Paper plugin offline:
//   node minecraft-plugin/mock-api/mock-server.mjs   (listens on :3000)
import http from 'node:http';

const PORT = Number(process.env.PORT || 3000);
const memories = new Map(); // `${worldId}:${npc.id}:${player.id}` -> Memory

const clamp = (n) => Math.max(-100, Math.min(100, n));

function pick(npc, player, event, mem) {
  const t = npc.traits || {};
  const scared = (t.bravery ?? 0.5) < 0.5;
  switch (event.type) {
    case 'hit':
      return scared ? ['fearful', 'flee', -15, 20, -5] : ['offensive', 'call_guards', -20, 5, -10];
    case 'threaten':
      return scared ? ['fearful', 'flee', -10, 25, 0] : ['defensive', 'call_guards', -10, 5, 0];
    case 'steal': return ['suspicious', 'refuse_trade', -20, 0, -5];
    case 'insult': return ['rival', 'none', -10, 0, -5];
    case 'gift': return ['grateful', mem.trust > 20 ? 'give_item' : 'discount', 15, -5, 5];
    case 'help': return ['grateful', 'discount', 15, -5, 10];
    case 'trade': return [mem.trust > 30 ? 'friendly' : 'trade', mem.trust > 30 ? 'discount' : 'none', 3, 0, 2];
    case 'leave': return ['farewell', 'none', 0, 0, 0];
    case 'approach':
      if (mem.trust < -30) return ['suspicious', 'refuse_trade', 0, 0, 0];
      return [mem.interactions > 0 ? 'recognition' : 'stranger', 'none', 0, 0, 0];
    default: // talk
      if (mem.trust < -30) return ['suspicious', 'refuse_trade', 0, 0, 0];
      if (mem.fear > 40) return ['fearful', 'none', 0, -2, 0];
      if (player.level >= 30 || player.armorTier >= 4) return ['curious', 'none', 1, 0, 3];
      return [mem.interactions > 2 ? 'friendly' : 'stranger', 'none', 2, 0, 0];
  }
}

const LINES = {
  stranger: (n, p) => `Hm. I don't know you, ${p}. What brings you here?`,
  recognition: (n, p) => `Ah, ${p}, back again I see.`,
  friendly: (n, p) => `Good to see you, ${p}! Need anything?`,
  curious: (n, p) => `That's quite the gear, ${p}. Where have you been?`,
  grateful: (n, p) => `For me? Thank you, ${p}. I won't forget this.`,
  trade: () => `A fair deal. Come back any time.`,
  suspicious: (n, p) => `I'm watching you, ${p}. No trades today.`,
  fearful: () => `P-please, stay back!`,
  offensive: (n, p) => `You'll regret that, ${p}! Guards!`,
  defensive: () => `Put that weapon away. Now.`,
  rival: () => `Hmph. Mind your words.`,
  farewell: (n, p) => `Safe travels, ${p}.`,
};

function react(req) {
  const { npc, player, event, worldId = 'default' } = req;
  if (!npc?.id || !player?.id || !event?.type) throw new Error('npc.id, player.id and event.type are required');
  const key = `${worldId}:${npc.id}:${player.id}`;
  const mem = memories.get(key) ?? { trust: 0, fear: 0, respect: 0, interactions: 0, lastEvents: [] };
  let [reaction, action, dTrust, dFear, dRespect] = pick(npc, player, event, mem);
  const enabled = npc.enabledReactions?.length ? npc.enabledReactions : Object.keys(LINES);
  const trace = [{ step: 'select', detail: `mock rules: ${event.type} -> ${reaction}` },
    { step: 'guardrail', detail: 'profile ignored (identity never used)' }];
  if (!enabled.includes(reaction)) {
    trace.push({ step: 'select', detail: `${reaction} disabled for this NPC -> stranger` });
    reaction = 'stranger';
  }
  mem.trust = clamp(mem.trust + dTrust);
  mem.fear = clamp(mem.fear + dFear);
  mem.respect = clamp(mem.respect + dRespect);
  mem.interactions += 1;
  mem.lastEvents = [...mem.lastEvents, { type: event.type, reaction, at: Date.now() }].slice(-10);
  memories.set(key, mem);
  trace.push({ step: 'fallback', detail: 'mock server: template line' }, { step: 'memory', detail: `trust ${mem.trust}` });
  return { reaction, line: LINES[reaction](npc.name, player.name), action, memory: mem, trace, source: 'fallback' };
}

http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/api/npc/react') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'POST /api/npc/react only' }));
  }
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
  req.on('end', () => {
    try {
      const out = react(JSON.parse(body));
      console.log(`${out.reaction.padEnd(11)} ${out.action.padEnd(12)} <- ${JSON.parse(body).event.type}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  });
}).listen(PORT, () => console.log(`mock Smart NPC API on http://localhost:${PORT}/api/npc/react`));
