/** Pits are numbered in sowing order on each side: 1 is where that side's stones start. */
export function pitNumber(pitIndex: number) {
  return pitIndex < 7 ? pitIndex + 1 : pitIndex - 6
}
