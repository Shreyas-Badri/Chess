import React from 'react';

interface ChessPieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  className?: string;
}

export const ChessPiece: React.FC<ChessPieceProps> = ({ type, color, className = '' }) => {
  const isWhite = color === 'w';

  switch (type) {
    case 'p': // PAWN
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 45 45"
          className={`chess-piece-svg ${className}`}
        >
          {isWhite ? (
            <path
              d="m 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 l 23,0 c 0,-7.92 -4.41,-12.41 -7.41,-13.47 C 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z"
              style={{
                opacity: 1,
                fill: '#ffffff',
                fillOpacity: 1,
                fillRule: 'nonzero',
                stroke: '#1a1a1a',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'miter',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            />
          ) : (
            <path
              d="m 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 l 23,0 c 0,-7.92 -4.41,-12.41 -7.41,-13.47 C 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z"
              style={{
                opacity: 1,
                fill: '#262421',
                fillOpacity: 1,
                fillRule: 'nonzero',
                stroke: '#181715',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'miter',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            />
          )}
        </svg>
      );

    case 'n': // KNIGHT
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 45 45"
          className={`chess-piece-svg ${className}`}
        >
          {isWhite ? (
            <g
              style={{
                opacity: 1,
                fill: 'none',
                fillOpacity: 1,
                fillRule: 'evenodd',
                stroke: '#1a1a1a',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <path
                d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"
                style={{ fill: '#ffffff', fillOpacity: 1, stroke: '#1a1a1a' }}
              />
              <path
                d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,7.4 17.07,8.07 18,9 C 19.52,10.52 18.48,12.48 22,10 z"
                style={{ fill: '#ffffff', fillOpacity: 1, stroke: '#1a1a1a' }}
              />
              <circle cx="9.5" cy="25.5" r="1" style={{ fill: '#1a1a1a', stroke: '#1a1a1a' }} />
              <path
                d="M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z"
                transform="matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)"
                style={{ fill: '#1a1a1a', stroke: '#1a1a1a' }}
              />
            </g>
          ) : (
            <g
              style={{
                opacity: 1,
                fill: 'none',
                fillOpacity: 1,
                fillRule: 'evenodd',
                stroke: '#181715',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <path
                d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"
                style={{ fill: '#262421', fillOpacity: 1, stroke: '#181715' }}
              />
              <path
                d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,7.4 17.07,8.07 18,9 C 19.52,10.52 18.48,12.48 22,10 z"
                style={{ fill: '#262421', fillOpacity: 1, stroke: '#181715' }}
              />
              <circle cx="9.5" cy="25.5" r="1" style={{ fill: '#e6e6e6', stroke: '#e6e6e6' }} />
              <path
                d="M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z"
                transform="matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)"
                style={{ fill: '#e6e6e6', stroke: '#e6e6e6' }}
              />
              <path
                d="M 24.55,10.4 C 24.28,11.3 23.3,11.5 22.5,11 C 21.6,10.5 21,9.8 21.5,9 C 22,8.2 23.1,8.3 23.7,8.8 C 24.3,9.3 24.7,9.7 24.55,10.4 z"
                style={{ fill: '#ffffff', stroke: 'none' }}
              />
            </g>
          )}
        </svg>
      );

    case 'b': // BISHOP
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 45 45"
          className={`chess-piece-svg ${className}`}
        >
          {isWhite ? (
            <g
              style={{
                opacity: 1,
                fill: 'none',
                fillRule: 'evenodd',
                stroke: '#1a1a1a',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <g
                style={{
                  fill: '#ffffff',
                  fillOpacity: 1,
                  stroke: '#1a1a1a',
                  strokeLinecap: 'butt',
                }}
              >
                <path d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z" />
                <path d="M 12,36 C 11.27,33.58 12.8,28.87 15,26 C 17.2,23.13 18,21 18,17 C 18,12 20,9 22.5,9 C 25,9 27,12 27,17 C 27,21 27.8,23.13 30,26 C 32.2,28.87 33.73,33.58 33,36 C 33,36 28.5,35 22.5,35 C 16.5,35 12,36 12,36 z" />
                <path d="M 22.5,6 C 21.67,6 21,6.67 21,7.5 C 21,8.33 21.67,9 22.5,9 C 23.33,9 24,8.33 24,7.5 C 24,6.67 23.33,6 22.5,6 z" />
              </g>
              <path
                d="M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18"
                style={{
                  fill: 'none',
                  stroke: '#1a1a1a',
                  strokeLinejoin: 'miter',
                }}
              />
            </g>
          ) : (
            <g
              style={{
                opacity: 1,
                fill: 'none',
                fillRule: 'evenodd',
                stroke: '#181715',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <g
                style={{
                  fill: '#262421',
                  fillOpacity: 1,
                  stroke: '#181715',
                  strokeLinecap: 'butt',
                }}
              >
                <path d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z" />
                <path d="M 12,36 C 11.27,33.58 12.8,28.87 15,26 C 17.2,23.13 18,21 18,17 C 18,12 20,9 22.5,9 C 25,9 27,12 27,17 C 27,21 27.8,23.13 30,26 C 32.2,28.87 33.73,33.58 33,36 C 33,36 28.5,35 22.5,35 C 16.5,35 12,36 12,36 z" />
                <path d="M 22.5,6 C 21.67,6 21,6.67 21,7.5 C 21,8.33 21.67,9 22.5,9 C 23.33,9 24,8.33 24,7.5 C 24,6.67 23.33,6 22.5,6 z" />
              </g>
              <path
                d="M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18"
                style={{
                  fill: 'none',
                  stroke: '#ffffff',
                  strokeLinejoin: 'miter',
                }}
              />
            </g>
          )}
        </svg>
      );

    case 'r': // ROOK
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 45 45"
          className={`chess-piece-svg ${className}`}
        >
          {isWhite ? (
            <g
              style={{
                opacity: 1,
                fill: '#ffffff',
                fillOpacity: 1,
                fillRule: 'evenodd',
                stroke: '#1a1a1a',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <path
                d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14"
                style={{ strokeLinecap: 'butt' }}
              />
              <path d="M 34,14 L 31,17 L 14,17 L 11,14" />
              <path
                d="M 13,17 L 13,32 L 32,32 L 32,17"
                style={{ strokeLinecap: 'butt', strokeLinejoin: 'miter' }}
              />
              <path d="M 14,29.5 L 31,29.5" style={{ fill: 'none', stroke: '#1a1a1a' }} />
              <path d="M 14,16.5 L 31,16.5" style={{ fill: 'none', stroke: '#1a1a1a' }} />
            </g>
          ) : (
            <g
              style={{
                opacity: 1,
                fill: '#262421',
                fillOpacity: 1,
                fillRule: 'evenodd',
                stroke: '#181715',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <path
                d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14"
                style={{ strokeLinecap: 'butt' }}
              />
              <path d="M 34,14 L 31,17 L 14,17 L 11,14" />
              <path
                d="M 13,17 L 13,32 L 32,32 L 32,17"
                style={{ strokeLinecap: 'butt', strokeLinejoin: 'miter' }}
              />
              <path d="M 14,29.5 L 31,29.5" style={{ fill: 'none', stroke: '#ffffff' }} />
              <path d="M 14,16.5 L 31,16.5" style={{ fill: 'none', stroke: '#ffffff' }} />
            </g>
          )}
        </svg>
      );

    case 'q': // QUEEN
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 45 45"
          className={`chess-piece-svg ${className}`}
        >
          {isWhite ? (
            <g
              style={{
                opacity: 1,
                fill: '#ffffff',
                fillOpacity: 1,
                fillRule: 'evenodd',
                stroke: '#1a1a1a',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <path d="M 8 12 A 2 2 0 1 1 4,12 A 2 2 0 1 1 8 12 z" />
              <path d="M 24.5 7.5 A 2 2 0 1 1 20.5,7.5 A 2 2 0 1 1 24.5 7.5 z" />
              <path d="M 41 12 A 2 2 0 1 1 37,12 A 2 2 0 1 1 41 12 z" />
              <path d="M 16 8.5 A 2 2 0 1 1 12,8.5 A 2 2 0 1 1 16 8.5 z" />
              <path d="M 33 8.5 A 2 2 0 1 1 29,8.5 A 2 2 0 1 1 33 8.5 z" />
              <path
                d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38,14 L 31,25 L 22.5,10 L 14,25 L 7,14 L 9,26 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 10.5,36 10.5,36 C 9,37.5 11,38.5 11,38.5 L 34,38.5 C 34,38.5 36,37.5 34.5,36 C 34.5,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 11.5,30 C 15,29 30,29 33.5,30"
                style={{ fill: 'none' }}
              />
              <path
                d="M 12,33.5 C 18,32.5 27,32.5 33,33.5"
                style={{ fill: 'none' }}
              />
            </g>
          ) : (
            <g
              style={{
                opacity: 1,
                fill: '#262421',
                fillOpacity: 1,
                fillRule: 'evenodd',
                stroke: '#181715',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
                strokeDasharray: 'none',
                strokeOpacity: 1,
              }}
            >
              <path d="M 8 12 A 2 2 0 1 1 4,12 A 2 2 0 1 1 8 12 z" />
              <path d="M 24.5 7.5 A 2 2 0 1 1 20.5,7.5 A 2 2 0 1 1 24.5 7.5 z" />
              <path d="M 41 12 A 2 2 0 1 1 37,12 A 2 2 0 1 1 41 12 z" />
              <path d="M 16 8.5 A 2 2 0 1 1 12,8.5 A 2 2 0 1 1 16 8.5 z" />
              <path d="M 33 8.5 A 2 2 0 1 1 29,8.5 A 2 2 0 1 1 33 8.5 z" />
              <path
                d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38,14 L 31,25 L 22.5,10 L 14,25 L 7,14 L 9,26 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 10.5,36 10.5,36 C 9,37.5 11,38.5 11,38.5 L 34,38.5 C 34,38.5 36,37.5 34.5,36 C 34.5,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z"
                style={{ strokeLinecap: 'butt' }}
              />
              <path
                d="M 11.5,30 C 15,29 30,29 33.5,30"
                style={{ fill: 'none', stroke: '#ffffff' }}
              />
              <path
                d="M 12,33.5 C 18,32.5 27,32.5 33,33.5"
                style={{ fill: 'none', stroke: '#ffffff' }}
              />
            </g>
          )}
        </svg>
      );

    case 'k': // KING (Chess.com Neo Style)
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 45 45"
          className={`chess-piece-svg ${className}`}
        >
          {isWhite ? (
            <g
              style={{
                fill: 'none',
                fillRule: 'evenodd',
                stroke: '#1a1a1a',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
              }}
            >
              {/* Top Cross */}
              <path d="M 22.5,5.5 L 22.5,12" style={{ strokeWidth: 2 }} />
              <path d="M 19,8.5 L 26,8.5" style={{ strokeWidth: 2 }} />

              {/* Main Body Silhouette */}
              <path
                d="M 11.5,39 L 33.5,39 C 33.5,39 36,38 36,36 C 36,34 34,33 34,33 C 34,33 36,31.5 36,29.5 C 36,27.5 33.5,26.5 33.5,26.5 C 24,8.5 21,8.5 11.5,26.5 C 11.5,26.5 9,27.5 9,29.5 C 9,31.5 11,33 11,33 C 11,33 9,34 9,36 C 9,38 11.5,39 11.5,39 z"
                style={{ fill: '#ffffff', stroke: '#1a1a1a', strokeWidth: 1.5 }}
              />

              {/* Crown Arches & Contours */}
              <path
                d="M 22.5,12 C 19.5,17 16.5,21.5 13.5,25.5"
                style={{ fill: 'none', stroke: '#1a1a1a', strokeWidth: 1.4 }}
              />
              <path
                d="M 22.5,12 C 25.5,17 28.5,21.5 31.5,25.5"
                style={{ fill: 'none', stroke: '#1a1a1a', strokeWidth: 1.4 }}
              />
              <path
                d="M 16.5,16.5 C 19.5,18 25.5,18 28.5,16.5"
                style={{ fill: 'none', stroke: '#1a1a1a', strokeWidth: 1.3 }}
              />

              {/* Waist Belt */}
              <path
                d="M 11.5,30 C 17,28.5 28,28.5 33.5,30"
                style={{ fill: 'none', stroke: '#1a1a1a', strokeWidth: 1.5 }}
              />

              {/* Base Pedestal Curve */}
              <path
                d="M 11.5,36.5 C 17,38 28,38 33.5,36.5"
                style={{ fill: 'none', stroke: '#1a1a1a', strokeWidth: 1.5 }}
              />

              {/* Crown Jewel */}
              <circle cx="22.5" cy="22" r="2.2" style={{ fill: '#1a1a1a', stroke: 'none' }} />
            </g>
          ) : (
            <g
              style={{
                fill: 'none',
                fillRule: 'evenodd',
                stroke: '#181715',
                strokeWidth: 1.5,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeMiterlimit: 4,
              }}
            >
              {/* Top Cross */}
              <path d="M 22.5,5.5 L 22.5,12" style={{ stroke: '#ffffff', strokeWidth: 2 }} />
              <path d="M 19,8.5 L 26,8.5" style={{ stroke: '#ffffff', strokeWidth: 2 }} />

              {/* Main Body Silhouette */}
              <path
                d="M 11.5,39 L 33.5,39 C 33.5,39 36,38 36,36 C 36,34 34,33 34,33 C 34,33 36,31.5 36,29.5 C 36,27.5 33.5,26.5 33.5,26.5 C 24,8.5 21,8.5 11.5,26.5 C 11.5,26.5 9,27.5 9,29.5 C 9,31.5 11,33 11,33 C 11,33 9,34 9,36 C 9,38 11.5,39 11.5,39 z"
                style={{ fill: '#262421', stroke: '#181715', strokeWidth: 1.5 }}
              />

              {/* Crown Arches & Contours */}
              <path
                d="M 22.5,12 C 19.5,17 16.5,21.5 13.5,25.5"
                style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 1.4 }}
              />
              <path
                d="M 22.5,12 C 25.5,17 28.5,21.5 31.5,25.5"
                style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 1.4 }}
              />
              <path
                d="M 16.5,16.5 C 19.5,18 25.5,18 28.5,16.5"
                style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 1.3 }}
              />

              {/* Waist Belt */}
              <path
                d="M 11.5,30 C 17,28.5 28,28.5 33.5,30"
                style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 1.5 }}
              />

              {/* Base Pedestal Curve */}
              <path
                d="M 11.5,36.5 C 17,38 28,38 33.5,36.5"
                style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 1.5 }}
              />

              {/* Crown Jewel */}
              <circle cx="22.5" cy="22" r="2.2" style={{ fill: '#ffffff', stroke: 'none' }} />
            </g>
          )}
        </svg>
      );
  }
};
