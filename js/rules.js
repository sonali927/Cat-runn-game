'use strict';
// All tunable Phase 3 numbers live here.
const MODES = {
  easy:      { name: 'Easy', goal: 100, speed: 13, gap: 20, double: 0.15, trail: 5, powerEvery: 11, multiplier: 1 },
  difficult: { name: 'Difficult', goal: 300, speed: 16, gap: 17, double: 0.4, trail: 4, powerEvery: 15, multiplier: 1.5 },
  hard:      { name: 'Hard', goal: 500, speed: 20, gap: 17, double: 0.6, trail: 4, powerEvery: 19, multiplier: 2 }
};
const SCORE = { coin: 10, nearMiss: 25, comboWindow: 2.5, comboStep: 10, maxComboBonus: 4 };
const POWER = { shield: { seconds: 10, color: '#4fc3ff' }, magnet: { seconds: 8, color: '#ff5a5a' }, magnetRadius: 16 };
const ENDLESS = { speedPerSecond: 0.12, maxExtraSpeed: 8 };
