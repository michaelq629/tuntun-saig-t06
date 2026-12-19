export const RULES = Object.freeze({
  pointsPerYuan: 1,
  redeemBlock: 100,
  redeemValue: 500,
  redeemMaxShare: 0.5,
  pointsLifeDays: 180,
  bday: Object.freeze({ value: 1000, min: 2000, before: 7, after: 7, minGapDays: 300 }),
  reminderGapDays: 7,
  claimHours: 2,
  repurchaseWindowDays: 30,
  customMaxLen: 60,
});
export const DAY = 86_400_000;
export const pointsToFen = (pts: number) => Math.floor(pts / RULES.redeemBlock) * RULES.redeemValue;
