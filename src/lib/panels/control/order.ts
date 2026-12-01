/**
 * SveltePlot puts the first value of a y band domain at the bottom; ranked lists (largest first) and tables read
 * top-down, so their domain is reversed.
 */
export const topDown = <T>(xs: readonly T[]): T[] => [...xs].reverse()
