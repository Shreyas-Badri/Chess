# Chess Pass & Play (Chess.com Style)

A modern, responsive, two-player pass-and-play chess web application built with **React**, **TypeScript**, **CSS**, and **`chess.js`**. The app features a **Chess.com**-inspired aesthetic, strict adherence to all FIDE chess rules, flexible time controls (including an unlimited mode), and an auto-flipping board orientation setting.

---

## ♟ Features

### 1. Board & Visual Design (Chess.com Style)
- **Palette**: Classic Chess.com green (`#739552`) and cream (`#ebecd0`) board.
- **Coordinates**: Rank numbers (1–8) and file letters (a–h) rendered directly inside corner squares with contrasting adaptive colors.
- **Move Visuals**:
  - Selected square highlight (`#bbcb2b`).
  - Last-move yellow highlights (`#f5f682` / `#b9ca43`).
  - Legal move dots for empty squares.
  - Legal capture rings around enemy pieces.
  - Red radial pulse alert on the King's square when in check.
- **Vector Piece Set**: High-fidelity SVG definitions for all 12 pieces (King, Queen, Rook, Bishop, Knight, Pawn for White & Black) styled after Chess.com's Neo vector set.

### 2. Auto-Flip Board on Turn (Pass & Play)
- **Toggle Switch**: `"Turn board after each turn"` positioned directly below the board.
  - When **enabled**: As soon as White moves, the board perspective flips so **Black is at the bottom**. When Black moves, it flips so **White is at the bottom**.
  - When **disabled**: The board remains oriented to whichever perspective the players choose.
- **Manual Flip Button**: Quick 1-click rotation button (`RotateCcw`) to flip perspective at any moment.
- **Dynamic Player Cards**: Top and bottom player cards automatically swap positions to reflect whichever player is physically sitting at the bottom of the device.

### 3. Time Controls (Including Unlimited Mode)
- **Unlimited Mode (No Timer / ∞)**: Play with no clock pressure or time constraints.
- **Timed Presets**:
  - **Bullet**: `1 min`, `1 | 1`, `2 | 1`
  - **Blitz**: `3 min`, `3 | 2`, `5 min`, `5 | 5`
  - **Rapid**: `10 min`, `15 | 10`
  - **Classical**: `30 min`
  - **Custom**: User-defined minutes and increment seconds.
- **Clock Features**:
  - Clocks start on the first move.
  - Sub-second decimal countdown when under 10 seconds (e.g., `0:08.4`).
  - Pulsing red alert when time drops below 20 seconds.
  - FIDE Article 6.9 compliant timeout: if a player's clock hits zero, but the opponent lacks sufficient mating material, the result is automatically ruled a draw.

### 4. 100% Strict FIDE Chess Rules
Powered by `chess.js`:
- **En Passant**: Pawns moving two squares can be captured en passant diagonally on the immediately following move.
- **Castling**: Kingside (`O-O`) and Queenside (`O-O-O`), with strict validation against castling through, out of, or into check.
- **Absolute Pins**: Pieces cannot move if doing so exposes their King to check.
- **Pawn Promotion**: Moving a pawn to the final rank displays an interactive modal dialog offering Queen, Rook, Bishop, or Knight.
- **Game End Conditions**: Checkmate, Stalemate (Draw), Threefold Repetition (Draw), 50-Move Rule (Draw), Insufficient Material (Draw), Resignation & Mutual Draw Offers, Timeout Forfeit.

### 5. Sound FX (Web Audio API)
- Zero external audio files and zero latency.
- Synthesized sound effects for piece moves, captures, castling, check warnings, and game-over victory chimes.
- Audio toggle in the top bar.

---

## 🛠 Tech Stack

- **Framework**: React 19 + TypeScript
- **Bundler**: Vite
- **Chess Engine**: `chess.js` (v1.4.0)
- **Icons**: `lucide-react`
- **Effects**: `canvas-confetti`
- **Styling**: Pure CSS (responsive desktop & mobile)

---

## 🚀 Getting Started

### Installation
```bash
npm install
```

### Development
```bash
npm run dev
```
Open [http://localhost:5173/](http://localhost:5173/) in your browser.

### Production Build
```bash
npm run build
```

### Run Rules Verification Tests
```bash
node test/rules_verification.mjs
```

---

## 📄 License
MIT
