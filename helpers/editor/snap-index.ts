import { distance } from './geometry';
import { type Coord, type EditorFiles, isSection } from './types';

const CELL = 0.002;

export type IndexedVertex = { coord: Coord; uid: string; path: string; index: number; end: boolean };

export class SnapIndex {
  private cells = new Map<string, IndexedVertex[]>();

  constructor(files: EditorFiles) {
    for (const file of Object.values(files)) {
      for (const item of file.items) {
        if (!isSection(item.feature)) {
          continue;
        }
        const coordinates = item.feature.geometry.coordinates;
        coordinates.forEach((coord, index) => {
          const key = this.key(Math.floor(coord[0] / CELL), Math.floor(coord[1] / CELL));
          const vertex = {
            coord,
            uid: item.uid,
            path: file.path,
            index,
            end: index === 0 || index === coordinates.length - 1,
          };
          const cell = this.cells.get(key);
          if (cell) {
            cell.push(vertex);
          } else {
            this.cells.set(key, [vertex]);
          }
        });
      }
    }
  }

  private key(x: number, y: number) {
    return `${x}:${y}`;
  }

  nearest(point: Coord, maxDistance: number, accept?: (vertex: IndexedVertex) => boolean): IndexedVertex | null {
    const reach = Math.max(1, Math.ceil(maxDistance / 111000 / Math.cos((point[1] * Math.PI) / 180) / CELL));
    const cx = Math.floor(point[0] / CELL);
    const cy = Math.floor(point[1] / CELL);
    let best: IndexedVertex | null = null;
    let bestScore = Infinity;
    for (let x = cx - reach; x <= cx + reach; x++) {
      for (let y = cy - reach; y <= cy + reach; y++) {
        for (const vertex of this.cells.get(this.key(x, y)) ?? []) {
          if (accept && !accept(vertex)) {
            continue;
          }
          const gap = distance(point, vertex.coord);
          if (gap > maxDistance) {
            continue;
          }
          const score = vertex.end ? gap * 0.6 : gap;
          if (score < bestScore) {
            best = vertex;
            bestScore = score;
          }
        }
      }
    }
    return best;
  }
}
