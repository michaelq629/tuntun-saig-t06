import { DocWriter } from './pdf-doc.mjs';
import { dateTimeText, clockText, shortDateText } from './china-time.mjs';
import { planChecks } from './plan-checks.mjs';
import { POSTER_THEMES, DEFAULT_THEME } from './poster.mjs';
import { scheduledTimes } from './reminders.mjs';
import { RED_LINE } from './privacy.mjs';

const LABELS = {
  zh: { doc: '活动策划案', overview: '概况', when: '时间', meet: '集合', venue: '地点', capacity: '名额', staff: '工作人员', budget: '预算', checks: '可执行性检查', run: '流程（Run of show）', time: '时间', block: '环节', owner: '负责', detail: '要点', roles: '分工', role: '角色', count: '人数', duty: '职责', prep: '倒排期', due: '日期', task: '任务', materials: '物料清单', item: '物料', qty: '数量', price: '单价', cost: '小计', rule: '算法', money: '预算表', amount: '金额', basis: '依据', total: '合计', risks: '风险与预案', risk: '风险', action: '应对', rain: '雨天预案', route: '路线与讲解要点', source: '来源', signup: '报名与提醒', staffOnly: '（工作人员）', system: '系统自动', people: '人', ok: '通过', warn: '注意', fail: '未通过', deadline: '报名截止', reminders: '自动提醒', retention: '数据保留' },
  en: { doc: 'Event plan', overview: 'Overview', when: 'When', meet: 'Meet', venue: 'Venue', capacity: 'Places', staff: 'Staff', budget: 'Budget', checks: 'Executability checks', run: 'Run of show', time: 'Time', block: 'Block', owner: 'Owner', detail: 'Notes', roles: 'Roles', role: 'Role', count: 'People', duty: 'Duty', prep: 'Prep schedule', due: 'Due', task: 'Task', materials: 'Materials', item: 'Item', qty: 'Qty', price: 'Unit', cost: 'Cost', rule: 'Rule', money: 'Budget', amount: 'Amount', basis: 'Basis', total: 'Total', risks: 'Risks and responses', risk: 'Risk', action: 'Response', rain: 'Rain plan', route: 'Route and talking points', source: 'Source', signup: 'Sign-up and reminders', staffOnly: ' (staff)', system: 'System', people: 'people', ok: 'OK', warn: 'Note', fail: 'Fail', deadline: 'Sign-up closes', reminders: 'Automatic reminders', retention: 'Data retention' },
};

export async function buildPlanPdf(event, lang = 'zh', now = Date.now()) {
  const label = LABELS[lang];
  const plan = event.plan;
  const roleName = (id) => (id === 'system' ? label.system : plan.roles.find((role) => role.id === id)?.name[lang] ?? id);
  const accent = (POSTER_THEMES[event.posterTheme] ?? POSTER_THEMES[DEFAULT_THEME]).accent;
  const writer = await DocWriter.create({ title: `${plan.input.theme} · ${label.doc}`, author: plan.input.organiser, createdAt: plan.createdAt, accent });
  writer.title(`${label.doc} · ${plan.input.theme}`, `${plan.input.organiser} · ${plan.formatNames.map((name) => name[lang]).join(' + ')}`);

  writer.heading(label.overview);
  writer.table([{ label: '', width: 36 }, { label: '', width: 142 }], [
    [label.when, `${dateTimeText(plan.startAt)[lang]}–${clockText(plan.endAt)} (${plan.guestMinutes} min)`],
    [label.meet, plan.meetingPoint[lang]],
    [label.venue, plan.input.venue],
    [label.capacity, `${plan.input.capacity} ${label.people}`],
    [label.staff, `${plan.staff} ${label.people}`],
    [label.budget, `¥${plan.budget.total} / ¥${plan.budget.budget}`],
  ]);

  const checks = planChecks(plan, now);
  writer.heading(`${label.checks} ${checks.passed}/${checks.total}`);
  writer.table([{ label: '', width: 18 }, { label: '', width: 50 }, { label: '', width: 110 }], checks.checks.map((item) => [label[item.status], item.label[lang], item.detail[lang]]));

  writer.heading(label.run);
  writer.table([{ label: label.time, width: 26 }, { label: label.block, width: 40 }, { label: label.owner, width: 28 }, { label: label.detail, width: 84 }],
    plan.timeline.map((block) => [`${clockText(block.startAt)}–${clockText(block.endAt)}`, `${block.title[lang]}${block.isStaffOnly ? label.staffOnly : ''}`, roleName(block.owner), block.detail[lang]]));

  writer.heading(label.roles);
  writer.table([{ label: label.role, width: 40 }, { label: label.count, width: 18, align: 'right' }, { label: label.duty, width: 120 }], plan.roles.map((role) => [role.name[lang], String(role.count), role.duty[lang]]));

  writer.heading(label.prep);
  writer.table([{ label: label.due, width: 40 }, { label: label.task, width: 108 }, { label: label.owner, width: 30 }], plan.prep.map((task) => [`${shortDateText(task.dueAt)[lang]} ${clockText(task.dueAt)}`, task.title[lang], roleName(task.owner)]));

  writer.heading(label.materials);
  writer.table([{ label: label.item, width: 52 }, { label: label.qty, width: 20, align: 'right' }, { label: label.price, width: 18, align: 'right' }, { label: label.cost, width: 20, align: 'right' }, { label: label.rule, width: 68 }],
    plan.materials.map((item) => [item.name[lang], `${item.quantity} ${item.unit[lang]}`, `¥${item.unitPrice}`, `¥${item.cost}`, item.rule[lang]]));

  writer.heading(label.money);
  writer.table([{ label: label.item, width: 60 }, { label: label.amount, width: 28, align: 'right' }, { label: label.basis, width: 90 }], [
    ...plan.budget.lines.map((line) => [line.name[lang], `¥${line.amount}`, line.rule[lang]]),
    Object.assign([label.total, `¥${plan.budget.total}`, `${label.budget} ¥${plan.budget.budget}`], { isTotal: true }),
  ]);

  writer.heading(label.risks);
  writer.table([{ label: label.risk, width: 40 }, { label: label.action, width: 110 }, { label: label.owner, width: 28 }], plan.risks.map((item) => [item.risk[lang], item.action[lang], roleName(item.owner)]));
  if (plan.rainPlan) {
    writer.heading(label.rain, { size: 11 });
    writer.textBlock(`${plan.rainPlan.trigger[lang]} → ${plan.rainPlan.action[lang]} ${plan.rainPlan.notify[lang]}`, { size: 9 });
  }

  if (plan.route) {
    writer.heading(label.route);
    plan.route.stops.forEach((stop, index) => {
      writer.textBlock(`${index + 1}. ${lang === 'en' ? stop.nameEn : stop.nameZh} · ${lang === 'en' ? stop.addressEn : stop.addressZh}`, { size: 10, weight: 'bold', gapAfter: 0.5 });
      for (const fact of stop.facts) writer.textBlock(`• ${fact[lang]}  ${label.source}: ${fact.source.publisher} ${fact.source.url}`, { size: 8, gapAfter: 0.5 });
    });
  }

  const times = scheduledTimes(plan);
  writer.heading(label.signup);
  writer.table([{ label: '', width: 40 }, { label: '', width: 138 }], [
    [label.deadline, dateTimeText(plan.signupDeadlineAt)[lang]],
    [label.reminders, `T−24h ${dateTimeText(times.t24)[lang]} · T−2h ${dateTimeText(times.t2)[lang]} · +1h ${dateTimeText(times.thanks)[lang]}`],
    [label.retention, RED_LINE[lang]],
  ]);
  const bytes = await writer.save();
  return { bytes, pages: writer.doc.getPageCount() };
}
