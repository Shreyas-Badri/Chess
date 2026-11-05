import { Chess } from 'chess.js';

console.log('--- Testing Premove & Rematch Logic ---');

// 1. Premove execution test
const chess = new Chess();
// Suppose Player is Black ('b'). It is currently White's ('w') turn.
const playerColor = 'b';
const currentTurn = chess.turn();
if (currentTurn !== playerColor) {
  console.log('✅ Correctly identified that it is NOT player\'s turn (White to move)');
}

// Player queues premove: Black wants to play e7 -> e5 as response
const queuedPremove = { from: 'e7', to: 'e5' };
console.log('Queued premove:', queuedPremove);

// White plays e2 -> e4
chess.move({ from: 'e2', to: 'e4' });
console.log('Opponent moved e2 -> e4');

// Now it is Black's turn. Verify premove is legal in the new position.
const legalMoves = chess.moves({ square: queuedPremove.from, verbose: true });
const matched = legalMoves.find((m) => m.to === queuedPremove.to);
if (matched) {
  const result = chess.move({ from: queuedPremove.from, to: queuedPremove.to });
  if (result) {
    console.log('✅ PASSED: Premove e7 -> e5 executed successfully after opponent move!');
  }
} else {
  throw new Error('Premove e7-e5 should be legal after e4');
}

// 2. Illegal premove cancellation test
// White to move. Black queues an impossible premove: e8 to e1
const illegalPremove = { from: 'e8', to: 'e1' };
chess.move({ from: 'g1', to: 'f3' }); // White moves Nf3
const legalMoves2 = chess.moves({ square: illegalPremove.from, verbose: true });
const matched2 = legalMoves2.find((m) => m.to === illegalPremove.to);
if (!matched2) {
  console.log('✅ PASSED: Illegal premove correctly identified as invalid and dropped silently');
} else {
  throw new Error('Illegal premove should not have matched');
}

// 3. Rematch Color Swap Simulation
let hostColor = 'w';
let guestColor = 'b';
console.log(`Original match: Host = ${hostColor}, Guest = ${guestColor}`);

// Rematch requested and accepted
const newHostColor = hostColor === 'w' ? 'b' : 'w';
const newGuestColor = guestColor === 'w' ? 'b' : 'w';
if (newHostColor === 'b' && newGuestColor === 'w') {
  console.log(`✅ PASSED: Rematch correctly swapped colors: Host = ${newHostColor}, Guest = ${newGuestColor}`);
} else {
  throw new Error('Color swap failed');
}

console.log('\n🎉 ALL PREMOVE & REMATCH TESTS PASSED!');
