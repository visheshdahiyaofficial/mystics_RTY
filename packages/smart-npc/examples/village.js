// A tiny text "game" using @mystics/smart-npc. Runs offline: node examples/village.js
// Set OLLAMA=1 to have a local Llama (Ollama) write the lines instead of templates.
const { createNpcBrain, openAICompatible } = require('@mystics/smart-npc');

const brain = createNpcBrain({
  worldId: 'save-slot-1',
  llm: process.env.OLLAMA ? openAICompatible({ baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' }) : undefined,
});

const bora = {
  id: 'bora',
  name: 'Bora',
  role: 'village blacksmith',
  personality: 'gruff, proud of her craft, hates thieves',
  traits: { bravery: 0.85, friendliness: 0.4, greed: 0.5 },
  enabledReactions: ['stranger', 'offensive', 'defensive', 'friendly', 'grateful', 'suspicious', 'trade', 'rival', 'recognition', 'farewell'],
};

const player = {
  id: 'player-1', name: 'Asha', level: 12, health: 18, maxHealth: 20, reputation: 10, armorTier: 2,
  heldItem: 'iron_sword', stats: { kills: 120, questsDone: 3 }, recentActions: [],
};

(async () => {
  for (const event of ['approach', { type: 'gift', item: 'bread' }, 'trade', 'steal', 'talk', 'leave']) {
    const r = await brain.react(bora, player, event);
    const m = r.memory;
    console.log(`${(typeof event === 'string' ? event : event.type).padEnd(8)} -> ${r.reaction.padEnd(11)} action=${r.action.padEnd(12)} trust=${m.trust} fear=${m.fear}  "${r.line}"`);
  }
  console.log('\nBora remembers:', await brain.recall('bora', 'player-1'));
})();
