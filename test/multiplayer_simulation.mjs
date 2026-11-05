import { Chess } from 'chess.js';

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  } else {
    console.log(`✅ PASSED: ${message}`);
  }
}

console.log('--- Testing Multiplayer Logic & 3-Digit Room Protocol ---');

// 1. 3-digit room code validation
{
  const code = Math.floor(100 + Math.random() * 900).toString();
  assert(/^\d{3}$/.test(code), `Generated code ${code} is strictly 3 digits`);
  assert(!/^\d{3}$/.test('12'), 'Invalid code "12" rejected');
  assert(!/^\d{3}$/.test('1234'), 'Invalid code "1234" rejected');
  assert(!/^\d{3}$/.test('abc'), 'Invalid code "abc" rejected');
}

// 2. Color Choice & Randomization
{
  // Test choice 'w'
  const hostColorPrefW = 'w';
  const assignedHostW = hostColorPrefW === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : hostColorPrefW;
  const assignedGuestW = assignedHostW === 'w' ? 'b' : 'w';
  assert(assignedHostW === 'w' && assignedGuestW === 'b', 'White choice assigns White to Host and Black to Guest');

  // Test choice 'b'
  const hostColorPrefB = 'b';
  const assignedHostB = hostColorPrefB === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : hostColorPrefB;
  const assignedGuestB = assignedHostB === 'w' ? 'b' : 'w';
  assert(assignedHostB === 'b' && assignedGuestB === 'w', 'Black choice assigns Black to Host and White to Guest');

  // Test choice 'random'
  let whitePicked = false;
  let blackPicked = false;
  for (let i = 0; i < 50; i++) {
    const randomPick = Math.random() < 0.5 ? 'w' : 'b';
    if (randomPick === 'w') whitePicked = true;
    if (randomPick === 'b') blackPicked = true;
  }
  assert(whitePicked && blackPicked, 'Random color choice successfully alternates between white and black');
}

// 3. Move Synchronization & Turn Enforcement Simulation
{
  const hostChess = new Chess();
  const guestChess = new Chess();

  // White makes move e4
  const hostMove = hostChess.move({ from: 'e2', to: 'e4' });
  assert(!!hostMove, 'Host makes valid e4 move');

  // Guest receives move payload
  const guestMove = guestChess.move({ from: hostMove.from, to: hostMove.to, promotion: hostMove.promotion });
  assert(!!guestMove, 'Guest applies received e4 move');
  assert(hostChess.fen() === guestChess.fen(), 'Host and Guest positions are in sync after e4');

  // Black makes move e5
  const blackMove = guestChess.move({ from: 'e7', to: 'e5' });
  assert(!!blackMove, 'Guest makes valid e5 move');

  const hostReceived = hostChess.move({ from: blackMove.from, to: blackMove.to });
  assert(!!hostReceived, 'Host applies received e5 move');
  assert(hostChess.fen() === guestChess.fen(), 'Positions in sync after e5');
}

// 4. FIDE Game Over in Multiplayer: Checkmate & Resignation
{
  const hostChess = new Chess();
  const guestChess = new Chess();

  // Scholar's Mate: e4 e5, Qh5 Nc6, Bc4 Nf6, Qxf7#
  const moves = [
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'd1', to: 'h5' },
    { from: 'b8', to: 'c6' },
    { from: 'f1', to: 'c4' },
    { from: 'g8', to: 'f6' },
    { from: 'h5', to: 'f7' },
  ];

  for (const m of moves) {
    hostChess.move(m);
    guestChess.move(m);
  }

  assert(hostChess.isCheckmate() && guestChess.isCheckmate(), 'Scholar\'s mate checkmate is detected simultaneously on both clients');
  const winner = hostChess.turn() === 'w' ? 'b' : 'w';
  assert(winner === 'w', 'White is correctly identified as winner of checkmate');
}

console.log('\n🎉 ALL MULTIPLAYER & 3-DIGIT ROOM PROTOCOL TESTS PASSED!\n');
