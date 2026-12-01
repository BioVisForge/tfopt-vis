import { describe, expect, it } from 'vitest'
import { bipartite, edgeWidth, nodeSize, widthClass, WIDTH_CLASSES } from '../../src/lib/derive/network-graph'

describe('network layout and sizes (net-graph)', () => {
  const edges = [
    { from: 'tf::TFA', to: 'target::G1' }, { from: 'tf::TFA', to: 'target::G2' }, { from: 'tf::TFA', to: 'target::G4' },
    { from: 'tf::TFB', to: 'target::G2' }, { from: 'tf::TFB', to: 'target::G3' }, { from: 'tf::TFB', to: 'target::G4' }, { from: 'tf::TFC', to: 'target::G3' },
  ]
  it('is deterministic and independent of the edge order; TFs left, targets right, y in [0, 1]', () => {
    const a = bipartite(edges)
    const b = bipartite([...edges].reverse())
    expect(a).toEqual(b)
    expect(a.left.map((p) => p.id).sort()).toEqual(['tf::TFA', 'tf::TFB', 'tf::TFC'])
    expect(a.right).toHaveLength(4)
    for (const p of [...a.left, ...a.right]) {
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1)
    }
    expect(a.left.every((p) => p.x === 0) && a.right.every((p) => p.x === 1)).toBe(true)
    // TFC only regulates G3, which TFB shares: they end up adjacent
    const y = new Map([...a.left, ...a.right].map((p) => [p.id, p.y]))
    expect(Math.abs(y.get('tf::TFC')! - y.get('tf::TFB')!)).toBeCloseTo(0.5, 12)
  })
  it("TFOpt's width 1 + 5·w/max and node size 12 + 2·log1p(degree)", () => {
    expect(edgeWidth(10, 10)).toBe(6)
    expect(edgeWidth(0, 10)).toBe(1)
    expect(edgeWidth(NaN, 10)).toBe(1)
    expect(widthClass(5, 10)).toBe(3.5)
    expect(WIDTH_CLASSES).toContain(widthClass(1, 3))
    expect(nodeSize(0)).toBe(12)
    expect(nodeSize(3)).toBeCloseTo(12 + 2 * Math.log(4), 14)
  })
})
