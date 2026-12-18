// Assumptions behind every number, and the rollout SOP for the café owner. Both languages, same order.
// {perDay}, {week}, {base}, {per}, {bonus} are filled from data/cafe.json on the page.

export const ASSUMPTIONS = {
  zh: [
    { tag: "假设", title: "营业时间", body: "每天 07:30 到 19:00，每周 7 天，每月约 30 天营业。理由：社区和办公区咖啡馆通常赶在上班前开门。上线前按这家店的实际营业时间修改。" },
    { tag: "假设", title: "高峰时段", body: "早高峰 07:30 到 09:30（上班前买咖啡），午高峰 11:30 到 13:30，下午茶 14:30 到 16:30。高峰时加开第二台咖啡机器人，多排 1 位远程操作员。上线前用店里收银系统近 3 个月的每小时销量核对。" },
    { tag: "假设", title: "季节高峰", body: "春节、五一、国庆黄金周、周末和寒暑假的客流会变。节假日前 2 周由经理延长高峰时段或增加人手。本演示排的是普通的一周，节假日调整还没有自动化。" },
    { tag: "法规", title: "每天 4 小时、每周 24 小时", body: "《劳动合同法》第 68 条：非全日制用工平均每日不超过四小时，每周累计不超过二十四小时。每人每周上限取本人申报的小时数和 24 小时中较小的。" },
    { tag: "法规", title: "工资最长 15 天结算一次", body: "《劳动合同法》第 72 条：非全日制用工劳动报酬结算支付周期最长不得超过十五日。" },
    { tag: "假设", title: "时薪", body: "时薪是基础 ¥{base}，每会操作一种机器人加 ¥{per}（最多 3 种，第二台咖啡机器人不重复计），带教老员工再加 ¥{bonus}。¥{base} 是假设的基础时薪。湖北省人民政府办公厅《关于调整全省最低工资标准的通知》（2025 年 12 月 1 日起执行）规定一档地区非全日制小时最低工资 24 元，武汉市区属一档；¥{base} 高于该标准。上线前按最新通知再核对。按技能加价，鼓励多学培训。" },
    { tag: "规则", title: "工时", body: "每条记录的时长从上班打卡算到下班打卡，四舍五入到整分钟。一个班最长 4 小时，不扣休息时间（假设：4 小时以内不强制安排休息）。" },
    { tag: "规则", title: "工资", body: "应发工资是合计工时按时薪折算，四舍五入到分。培训时间同样按时薪计酬。没有下班打卡的记录暂不计薪。" },
    { tag: "规则", title: "覆盖率和需要人时", body: "每天需要 {perDay}：3 台常开机器人各 11.5 小时，加上高峰机器人 3 段各 2 小时；一周 7 天共 {week}。覆盖率是已排人时占需要人时的比例。" },
    { tag: "规则", title: "空缺", body: "某个时段没有已培训、有空、也没超工时的员工，就列为空缺，绝不把人排到可用时间之外。经理可以招人、请员工调整可用时间，或临时安排。" },
    { tag: "假设", title: "培训时长", body: "每门课 30 到 45 分钟，是课程设计时的预计时长；实际时长按开始学习到完成签到计算并计薪。" },
    { tag: "示例数据", title: "员工资料", body: "20 位员工的姓名、可用时间、每周上限和培训情况都是虚构的示例数据，不是真人。" },
  ],
  en: [
    { tag: "Assumption", title: "Opening hours", body: "07:30 to 19:00 every day, 7 days a week, about 30 open days a month. Why: community and office-area cafés usually open before the working day starts. Change to this café's real hours before going live." },
    { tag: "Assumption", title: "Peak times", body: "Morning rush 07:30 to 09:30 (coffee before work), lunch rush 11:30 to 13:30, afternoon tea 14:30 to 16:30. At peaks a second barista robot runs, so one more remote operator is scheduled. Check against the till's hourly sales for the last 3 months before going live." },
    { tag: "Assumption", title: "Seasonal peaks", body: "Spring Festival, May Day, the National Day Golden Week, weekends and school holidays change the number of guests. Two weeks before a holiday the manager extends peak times or adds staff. This demo schedules an ordinary week; holiday changes are not automated yet." },
    { tag: "Law", title: "4 hours a day, 24 hours a week", body: "Labor Contract Law, Article 68: part-time work averages no more than 4 hours a day and no more than 24 hours a week. Each person's weekly limit is the smaller of their own stated hours and 24." },
    { tag: "Law", title: "Pay at least every 15 days", body: "Labor Contract Law, Article 72: part-time pay is settled at least every 15 days." },
    { tag: "Assumption", title: "Hourly rate", body: "The rate is a base of ¥{base}, plus ¥{per} for each robot the person can run (up to 3; the second barista robot is not counted twice), plus ¥{bonus} for a mentor. The ¥{base} base is an assumption. Under the Hubei Provincial Government's minimum-wage notice (in force from 1 Dec 2025), the part-time hourly minimum in tier-1 areas, which include urban Wuhan, is ¥24, so ¥{base} is above it. Check the latest notice again before going live. The skill premium rewards finishing training." },
    { tag: "Rule", title: "Hours", body: "Each record runs from clock-in to clock-out, rounded to the nearest minute. A shift is at most 4 hours, with no break deducted (assumption: no break is required within 4 hours)." },
    { tag: "Rule", title: "Pay", body: "Pay is the total time at the hourly rate, rounded to the fen. Training time is paid at the same rate. A record with no clock-out is not paid yet." },
    { tag: "Rule", title: "Coverage and hours needed", body: "Each day needs {perDay}: 3 always-on robots for 11.5 h each, plus the peak robot for three 2-hour peaks; {week} over 7 days. Coverage is the share of those hours that are scheduled." },
    { tag: "Rule", title: "Gaps", body: "A time with no trained, free person under their hour limits is listed as a gap; nobody is ever scheduled outside their available hours. The manager can hire, ask staff to adjust their hours, or arrange cover." },
    { tag: "Assumption", title: "Training length", body: "Each module takes 30 to 45 minutes as designed; the real time from Start to Finish and check in is what gets paid." },
    { tag: "Sample data", title: "Staff profiles", body: "The 20 staff, their available hours, weekly limits and training are made-up sample data, not real people." },
  ],
};

export const SOP = {
  zh: {
    intro: "给咖啡馆老板的上线步骤：约 4 周上线，之后每月复盘一次。每一步写明咖啡馆、我们团队和员工各做什么，交付什么，怎么验收。",
    labels: { when: "时间", steps: "步骤", cafe: "咖啡馆", us: "我们团队", staff: "员工", deliver: "交付物", check: "验收标准" },
    phases: [
      { name: "第 1 阶段：启动与调研", when: "第 1 周，3 个工作日", steps: "确认营业时间、高峰和节假日安排；导出收银系统近 3 个月每小时销量；确认机器人型号和远程操作账号；确认时薪公式不低于当地最低工资。", cafe: "店长提供营业时间、销量数据和机器人账号，指定 1 位经理负责。", us: "根据销量确定高峰时段和岗位数量，写进“假设与说明”页。", staff: "填写自己的可用时间和使用偏好（读屏、语音、大字）。", deliver: "经确认的假设清单和岗位表。", check: "店长逐条签字确认营业时间、高峰时段和时薪公式。" },
      { name: "第 2 阶段：部署与配置", when: "第 1 到 2 周，4 个工作日", steps: "部署系统；导入员工和培训课程；配置机器人岗位和高峰机器人；生成第一版排班。", cafe: "开通机器人远程访问和网络。", us: "部署、导入、配置，并运行全部自动检查。", staff: "无需操作。", deliver: "可以使用的系统地址和第一版排班。", check: "自动检查 0 个班超出可用时间；中英文每个按钮都点过并通过。" },
      { name: "第 3 阶段：培训", when: "第 2 周，3 个工作日", steps: "员工完成 5 门在线课程（计薪）；2 场线上带练，覆盖读屏和语音操作；经理学会重新生成排班和导出工资表。", cafe: "经理参加 1 小时培训。", us: "主持带练并答疑。", staff: "用自己习惯的方式（读屏、语音或键盘）完成课程并签到。", deliver: "培训签到记录。", check: "每位员工独立完成一次上班打卡和下班打卡；经理导出一次工资表。" },
      { name: "第 4 阶段：试运行", when: "第 3 到 4 周，1 个工资周期（不超过 15 天）", steps: "新旧打卡方式并行；每周对比工时和工资；收集员工反馈。", cafe: "经理每周核对一次。", us: "修复问题，按真实客流调整高峰时段。", staff: "正常上班，反馈不顺手的地方。", deliver: "试运行报告。", check: "工时和工资与人工核算相差 0 分；员工反馈的问题都有处理结果。" },
      { name: "第 5 阶段：上线与月度复盘", when: "第 5 周起，每月 1 次", steps: "停用旧方式；每月查看空缺和覆盖率；节假日前 2 周调整高峰安排。", cafe: "每月 30 分钟复盘会。", us: "每月提交空缺、覆盖率和工时报告。", staff: "每月更新可用时间。", deliver: "月度报告。", check: "空缺时段逐月减少；工资按时结算（不超过 15 天）。" },
    ],
  },
  en: {
    intro: "Rollout steps for the café owner: live in about 4 weeks, then a review every month. Each step says what the café, our team and the staff do, what is delivered and how it is accepted.",
    labels: { when: "When", steps: "Steps", cafe: "Café", us: "Our team", staff: "Staff", deliver: "Deliverable", check: "Acceptance check" },
    phases: [
      { name: "Phase 1: Kickoff and discovery", when: "Week 1, 3 working days", steps: "Confirm opening hours, peaks and holiday plans; export the last 3 months of hourly sales from the till; confirm robot models and remote-control accounts; confirm the pay formula is at or above the local minimum wage.", cafe: "Owner provides opening hours, sales data and robot accounts, and names one manager.", us: "Set peak times and stations from the sales data and write them into the Assumptions page.", staff: "Enter their available hours and how they like to use the app (screen reader, voice, large text).", deliver: "Signed-off assumptions and station list.", check: "Owner signs off opening hours, peak times and the pay formula, item by item." },
      { name: "Phase 2: Setup", when: "Weeks 1 to 2, 4 working days", steps: "Deploy; import staff and training modules; set up the robot stations and the peak robot; build the first schedule.", cafe: "Open remote access to the robots and the network.", us: "Deploy, import, configure and run every automatic check.", staff: "Nothing to do.", deliver: "Working site address and the first schedule.", check: "Automatic check: 0 shifts outside available hours; every button clicked and passing in Chinese and English." },
      { name: "Phase 3: Training", when: "Week 2, 3 working days", steps: "Staff finish the 5 online modules (paid); 2 live online practice sessions covering screen reader and voice use; the manager learns to rebuild the schedule and export the pay sheet.", cafe: "Manager attends a 1-hour session.", us: "Run the practice sessions and answer questions.", staff: "Finish and check in to each module their own way (screen reader, voice or keyboard).", deliver: "Training check-in records.", check: "Every staff member clocks in and out once on their own; the manager exports the pay sheet once." },
      { name: "Phase 4: Pilot", when: "Weeks 3 to 4, one pay period (15 days at most)", steps: "Run the old and new time clocks side by side; compare hours and pay every week; collect staff feedback.", cafe: "Manager checks once a week.", us: "Fix issues and tune peak times to real guest numbers.", staff: "Work as usual and report anything awkward.", deliver: "Pilot report.", check: "Hours and pay match the manual calculation to the fen; every staff issue has an answer." },
      { name: "Phase 5: Go-live and monthly review", when: "From week 5, once a month", steps: "Retire the old method; review gaps and coverage every month; adjust peaks two weeks before holidays.", cafe: "30-minute review meeting each month.", us: "Monthly report on gaps, coverage and hours.", staff: "Update available hours each month.", deliver: "Monthly report.", check: "Gaps go down month by month; pay is settled on time (15 days at most)." },
    ],
  },
};
