// Running-cost estimate for the Bagong House guest assistant, from the hotel's own schedule.
// Every input is either sourced or labelled as an assumption; run it to reproduce the SOP's numbers.
const rooms = 45; // sourced: Baidu Baike, Jiemian News (45 rooms)
const costPerAnswerUsd = 0.961406 / 90; // measured: total model cost of the last 90 test answers (eval/results, bagong-20 + adv-01 + adv-02)
const usdToCny = 7.2; // assumption: exchange rate, use the day's rate
const normal = { occupancy: 0.7, guestsPerRoom: 1.6, questionsPerGuest: 3 }; // assumptions, replace with the hotel's own figures in Phase 0
const peak = { occupancy: 0.95, guestsPerRoom: 1.6, questionsPerGuest: 4 }; // assumptions for holiday weeks
// Peak days per year (assumption built from dated events): Spring Festival holiday 8, cherry blossom 10-28 March 19,
// May Day holiday 5, National Day holiday 8, summer-holiday weekends (July-August) 18.
const peakDays = 8 + 19 + 5 + 8 + 18;
const normalDays = 365 - peakDays;
const perDay = (s: typeof normal) => rooms * s.occupancy * s.guestsPerRoom * s.questionsPerGuest;
const qNormal = perDay(normal);
const qPeak = perDay(peak);
const busiestHourShare = 0.2; // assumption: 20% of a day's questions fall in the busiest hour (arrivals after 15:00 check-in)
const yearQ = normalDays * qNormal + peakDays * qPeak;
const yearUsd = yearQ * costPerAnswerUsd;
const r = (x: number, d = 0) => Number(x.toFixed(d));
console.log(JSON.stringify({
  costPerAnswerUsd: r(costPerAnswerUsd, 4),
  questionsPerNormalDay: r(qNormal),
  questionsPerPeakDay: r(qPeak),
  busiestHourNormal: r(qNormal * busiestHourShare),
  busiestHourPeak: r(qPeak * busiestHourShare),
  peakDays, normalDays,
  costNormalDayCny: r(qNormal * costPerAnswerUsd * usdToCny, 1),
  costPeakDayCny: r(qPeak * costPerAnswerUsd * usdToCny, 1),
  questionsPerYear: r(yearQ),
  costPerYearCny: r(yearUsd * usdToCny),
  costPerMonthAvgCny: r((yearUsd * usdToCny) / 12),
}, null, 1));
