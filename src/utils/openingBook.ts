/**
 * Comprehensive Chess Opening Book for Game Review.
 * Maps common opening positions and standard move sequences up to 8 moves (16 plies)
 * to standard ECO opening names and recognized book moves.
 */

export interface BookEntry {
  name: string;
  eco?: string;
  moves: string[]; // SAN moves
}

// Canonical opening sequences
export const OPENING_BOOK: BookEntry[] = [
  // 1. e4 Openings
  // Italian Game & Giuoco Piano
  { name: 'Italian Game', eco: 'C50', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
  { name: 'Italian Game: Two Knights Defense', eco: 'C55', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { name: 'Italian Game: Hungarian Defense', eco: 'C50', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7'] },
  { name: 'Italian Game: Evans Gambit', eco: 'C51', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'] },
  { name: 'Italian Game: Giuoco Pianissimo', eco: 'C50', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6', 'c3'] },

  // Ruy Lopez
  { name: 'Ruy Lopez', eco: 'C60', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { name: 'Ruy Lopez: Morphy Defense', eco: 'C68', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'] },
  { name: 'Ruy Lopez: Berlin Defense', eco: 'C65', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { name: 'Ruy Lopez: Classical Defense', eco: 'C64', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Bc5'] },
  { name: 'Ruy Lopez: Closed', eco: 'C84', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'] },

  // Scotch Game & Four Knights
  { name: 'Scotch Game', eco: 'C45', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { name: 'Scotch Game: Classical', eco: 'C45', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5'] },
  { name: 'Scotch Game: Schmidt', eco: 'C45', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6'] },
  { name: 'Four Knights Game', eco: 'C47', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { name: 'Three Knights Game', eco: 'C46', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'] },

  // King's Pawn sidelines
  { name: "Petrov's Defense", eco: 'C42', moves: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { name: 'Philidor Defense', eco: 'C41', moves: ['e4', 'e5', 'Nf3', 'd6'] },
  { name: "King's Gambit", eco: 'C30', moves: ['e4', 'e5', 'f4'] },
  { name: "King's Gambit Accepted", eco: 'C33', moves: ['e4', 'e5', 'f4', 'exf4'] },
  { name: "King's Gambit Declined", eco: 'C30', moves: ['e4', 'e5', 'f4', 'Bc5'] },
  { name: 'Vienna Game', eco: 'C25', moves: ['e4', 'e5', 'Nc3'] },
  { name: 'Vienna Game: Falkbeer', eco: 'C26', moves: ['e4', 'e5', 'Nc3', 'Nf6'] },
  { name: "Bishop's Opening", eco: 'C23', moves: ['e4', 'e5', 'Bc4'] },
  { name: 'Center Game', eco: 'C21', moves: ['e4', 'e5', 'd4', 'exd4'] },
  { name: 'Danish Gambit', eco: 'C21', moves: ['e4', 'e5', 'd4', 'exd4', 'c3'] },

  // Open Game Sidelines & Attacks
  { name: 'Napoleon Attack', eco: 'C20', moves: ['e4', 'e5', 'Qf3'] },
  { name: 'Wayward Queen Attack', eco: 'C20', moves: ['e4', 'e5', 'Qh5'] },

  // Sicilian Defense
  { name: 'Sicilian Defense', eco: 'B20', moves: ['e4', 'c5'] },
  { name: 'Sicilian Defense: Open', eco: 'B27', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'] },
  { name: 'Sicilian Defense: Najdorf', eco: 'B90', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { name: 'Sicilian Defense: Dragon', eco: 'B70', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { name: 'Sicilian Defense: Classical', eco: 'B56', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'] },
  { name: 'Sicilian Defense: Scheveningen', eco: 'B80', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6'] },
  { name: 'Sicilian Defense: Four Knights', eco: 'B40', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'] },
  { name: 'Sicilian Defense: Kan', eco: 'B41', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'a6'] },
  { name: 'Sicilian Defense: Taimanov', eco: 'B46', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6'] },
  { name: 'Sicilian Defense: Alapin Variation', eco: 'B22', moves: ['e4', 'c5', 'c3'] },
  { name: 'Sicilian Defense: Closed', eco: 'B23', moves: ['e4', 'c5', 'Nc3'] },
  { name: 'Sicilian Defense: Grand Prix Attack', eco: 'B23', moves: ['e4', 'c5', 'Nc3', 'Nc6', 'f4'] },
  { name: 'Sicilian Defense: Bowdler Attack', eco: 'B20', moves: ['e4', 'c5', 'Bc4'] },

  // French Defense
  { name: 'French Defense', eco: 'C00', moves: ['e4', 'e6'] },
  { name: 'French Defense: Advance Variation', eco: 'C02', moves: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { name: 'French Defense: Exchange Variation', eco: 'C01', moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5'] },
  { name: 'French Defense: Classical', eco: 'C11', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'] },
  { name: 'French Defense: Winawer', eco: 'C15', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'] },
  { name: 'French Defense: Tarrasch', eco: 'C03', moves: ['e4', 'e6', 'd4', 'd5', 'Nd2'] },

  // Caro-Kann Defense
  { name: 'Caro-Kann Defense', eco: 'B10', moves: ['e4', 'c6'] },
  { name: 'Caro-Kann Defense: Advance Variation', eco: 'B12', moves: ['e4', 'c6', 'd4', 'd5', 'e5'] },
  { name: 'Caro-Kann Defense: Classical', eco: 'B18', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },
  { name: 'Caro-Kann Defense: Exchange Variation', eco: 'B13', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'] },
  { name: 'Caro-Kann Defense: Panov Attack', eco: 'B13', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'c4'] },
  { name: 'Caro-Kann Defense: Two Knights', eco: 'B11', moves: ['e4', 'c6', 'Nc3', 'd5', 'Nf3'] },

  // Other 1. e4 Defenses
  { name: 'Scandinavian Defense', eco: 'B01', moves: ['e4', 'd5'] },
  { name: 'Scandinavian Defense: Main Line', eco: 'B01', moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'] },
  { name: 'Pirc Defense', eco: 'B07', moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'] },
  { name: 'Modern Defense', eco: 'B06', moves: ['e4', 'g6', 'd4', 'Bg7'] },
  { name: "Alekhine's Defense", eco: 'B02', moves: ['e4', 'Nf6'] },
  { name: "Alekhine's Defense: Four Pawns Attack", eco: 'B03', moves: ['e4', 'Nf6', 'e5', 'Nd5', 'd4', 'd6', 'c4', 'Nb6', 'f4'] },

  // 2. d4 Openings
  // Queen's Gambit
  { name: "Queen's Gambit", eco: 'D06', moves: ['d4', 'd5', 'c4'] },
  { name: "Queen's Gambit Accepted", eco: 'D20', moves: ['d4', 'd5', 'c4', 'dxc4'] },
  { name: "Queen's Gambit Declined", eco: 'D30', moves: ['d4', 'd5', 'c4', 'e6'] },
  { name: "Queen's Gambit Declined: Orthodox", eco: 'D60', moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3'] },
  { name: "Queen's Gambit Declined: Tartakower", eco: 'D58', moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'h6', 'Bh4', 'b6'] },
  { name: 'Slav Defense', eco: 'D10', moves: ['d4', 'd5', 'c4', 'c6'] },
  { name: 'Semi-Slav Defense', eco: 'D43', moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6'] },
  { name: 'Catalan Opening', eco: 'E00', moves: ['d4', 'd5', 'c4', 'e6', 'Nf3', 'Nf6', 'g3'] },
  { name: 'Albin Counter-Gambit', eco: 'D08', moves: ['d4', 'd5', 'c4', 'e5'] },
  { name: 'Chigorin Defense', eco: 'D07', moves: ['d4', 'd5', 'c4', 'Nc6'] },

  // Indian Defenses
  { name: "King's Indian Defense", eco: 'E60', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'] },
  { name: "King's Indian: Classical", eco: 'E97', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5'] },
  { name: "King's Indian: Sämisch", eco: 'E80', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'f3'] },
  { name: 'Grünfeld Defense', eco: 'D80', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'] },
  { name: 'Grünfeld Defense: Exchange', eco: 'D85', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3'] },
  { name: 'Nimzo-Indian Defense', eco: 'E20', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { name: 'Nimzo-Indian: Classical', eco: 'E32', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'Qc2'] },
  { name: 'Nimzo-Indian: Rubinstein', eco: 'E40', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3'] },
  { name: "Queen's Indian Defense", eco: 'E12', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { name: 'Bogo-Indian Defense', eco: 'E11', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'Bb4+'] },
  { name: 'Benoni Defense', eco: 'A56', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5'] },
  { name: 'Modern Benoni', eco: 'A60', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6', 'Nc3', 'exd5', 'cxd5', 'd6'] },
  { name: 'Benko Gambit', eco: 'A57', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'] },
  { name: 'Budapest Gambit', eco: 'A51', moves: ['d4', 'Nf6', 'c4', 'e5'] },

  // Other 1. d4 Openings
  { name: 'London System', eco: 'D02', moves: ['d4', 'd5', 'Bf4'] },
  { name: 'London System: Classical', eco: 'D02', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4', 'e6', 'e3'] },
  { name: 'Torre Attack', eco: 'A46', moves: ['d4', 'Nf6', 'Nf3', 'e6', 'Bg5'] },
  { name: 'Colle System', eco: 'D05', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'e3', 'e6', 'Bd3', 'c5', 'c3'] },
  { name: 'Trompowsky Attack', eco: 'A45', moves: ['d4', 'Nf6', 'Bg5'] },
  { name: 'Blackmar-Diemer Gambit', eco: 'D00', moves: ['d4', 'd5', 'e4', 'dxe4', 'Nc3', 'Nf6', 'f3'] },
  { name: 'Dutch Defense', eco: 'A80', moves: ['d4', 'f5'] },
  { name: 'Dutch Defense: Leningrad', eco: 'A87', moves: ['d4', 'f5', 'g3', 'Nf6', 'Bg2', 'g6', 'Nf3', 'Bg7'] },

  // Flank Openings
  { name: 'English Opening', eco: 'A10', moves: ['c4'] },
  { name: 'English Opening: King’s English', eco: 'A20', moves: ['c4', 'e5'] },
  { name: 'English Opening: Symmetrical', eco: 'A30', moves: ['c4', 'c5'] },
  { name: 'English Opening: Anglo-Indian', eco: 'A15', moves: ['c4', 'Nf6'] },
  { name: 'Reti Opening', eco: 'A04', moves: ['Nf3'] },
  { name: 'Reti Opening: King’s Indian Attack', eco: 'A07', moves: ['Nf3', 'd5', 'g3', 'Nf6', 'Bg2', 'e6', 'O-O'] },
  { name: "Bird's Opening", eco: 'A02', moves: ['f4'] },
  { name: "Bird's Opening: From's Gambit", eco: 'A02', moves: ['f4', 'e5'] },
  { name: 'Nimzo-Larsen Attack', eco: 'A01', moves: ['b3'] },
  { name: "King's Fianchetto Opening", eco: 'A00', moves: ['g3'] },
];

/**
 * Builds a prefix tree of all book moves.
 */
class OpeningTree {
  private root: Map<string, any> = new Map();

  constructor() {
    for (const entry of OPENING_BOOK) {
      let current = this.root;
      for (let i = 0; i < entry.moves.length; i++) {
        const move = entry.moves[i];
        if (!current.has(move)) {
          current.set(move, {
            children: new Map(),
            openings: [],
          });
        }
        const node = current.get(move);
        node.openings.push(entry);
        current = node.children;
      }
    }
  }

  /**
   * Checks whether the given sequence of SAN moves is a recognized opening book line.
   * Returns matching opening details if found, or null if out of book.
   */
  public matchMoveSequence(historySan: string[]): { isBook: boolean; openingName?: string; eco?: string } {
    if (!historySan || historySan.length === 0) {
      return { isBook: true, openingName: 'Starting Position' };
    }

    let current = this.root;
    let lastMatchedOpening: BookEntry | null = null;

    for (let i = 0; i < historySan.length; i++) {
      const move = historySan[i];
      if (!current.has(move)) {
        return { isBook: false, openingName: lastMatchedOpening?.name, eco: lastMatchedOpening?.eco };
      }
      const node = current.get(move);
      if (node.openings.length > 0) {
        lastMatchedOpening = node.openings[node.openings.length - 1];
      }
      current = node.children;
    }

    return {
      isBook: true,
      openingName: lastMatchedOpening?.name || 'Book Move',
      eco: lastMatchedOpening?.eco,
    };
  }
}

export const openingTree = new OpeningTree();

/**
 * Checks if a played move is part of the opening book theory.
 */
export function isMoveInOpeningBook(historySan: string[]): { isBook: boolean; openingName?: string; eco?: string } {
  return openingTree.matchMoveSequence(historySan);
}
