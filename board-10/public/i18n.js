// zh / en UI strings. Default zh. Choice remembered per browser.
const I18N = {
  zh: {
    title: '统一预警看板', subtitle: '江岸区 · 巴公房子 / 黎黄陂路街区 · #01–#09 提示汇总', redline: 'AI 只做“提示”，不识别人脸、不定性，结论由值班员人工复核',
    live: '实时', liveOff: '连接中…', menu: '菜单', officer: '值班员', demo: '＋ 模拟一条新提示', report: '值班日报', audit: '处置台账', guide: '说明', tour: '演示教程',
    mapTitle: '街区点位图', mapHint: '示意图（非比例）· 点圆点选提示 · 点方块只看该摄像头', listTitle: '提示列表', listHint: '最新在上', detailTitle: '截图与复核',
    tabMap: '地图', tabList: '列表', tabDetail: '详情', tabReport: '日报',
    loginTitle: '选择值班员身份', loginHint: '演示环境无需密码。你的名字会写进每一条复核和处置记录，便于追溯。', loginOther: '或输入姓名', logout: '退出值班', loginOk: '开始值班', loginErr: '请选择或输入值班员姓名',
    cancel: '取消', submit: '提交记录', close: '关闭', auditTitle: '处置台账（只追加、不可改）', verify: '校验记录链',
    auditHint: '每条记录带上一条的指纹（SHA-256），任何一条被改动或删除，校验都会失败。',
    k_total: '本值班日提示', k_total_e: '今日 08:30 起收到的提示', k_open: '待复核', k_open_e: '还没人按过按钮', k_conf: '确认待处置', k_conf_e: '已确认、未处置完', k_done: '已处置', k_done_e: '确认并处置完毕', k_fa: '误报', k_fa_e: '看图判断不属实', k_resp: '平均响应(分钟)', k_resp_e: '收到→首次按钮，今日平均',
    f_all: '全部', f_day: '本值班日', f_48: '近48小时', f_type: '全部类型', f_level: '全部级别', f_cam: '全部点位', clearCam: '× 取消点位筛选',
    noAlerts: '没有符合筛选的提示', pick: '← 在列表、地图或截图条里点一条提示',
    d_id: '编号', d_src: '来源', d_level: '级别', d_cam: '点位', d_time: '发生', d_recv: '收到', d_conf: '置信度', d_count: '人数', d_status: '状态',
    aiNote: '这是 AI 提示，不是结论。系统不会自动确认或处置，必须由值班员看图后按下面的按钮。',
    a_confirm: '确认', a_false_alarm: '误报', a_handled: '已处置', a_note: '＋补充记录', a_received: '系统接收', a_login: '开始值班', a_logout: '退出值班',
    history: '处置记录（谁 · 何时 · 做了什么）', related: '同一点位的其他截图', aigc: 'AI 生成·模拟画面', uploaded: '子系统上传截图',
    r_confirm: '确认：这条提示属实', r_false_alarm: '判为误报', r_handled: '标记已处置', r_note: '补充记录',
    r_noteLbl: '说明（误报、已处置必填）', r_noteOpt: '说明（可选）', r_meta: '记录人：{o} · 时间：提交时自动记下 · 提交后不能修改或删除，只能追加新记录',
    r_change: '这条提示已被复核为“{s}”。更改结论必须写明原因。',
    q_confirm: ['看图核实，需到场', '已通知巡逻组前往', '已联系景区安保'], q_false_alarm: ['雨伞/自拍杆等长条物', '正常蹲下/坐下', '朋友打闹/表演', '排队区/活动区', '画面遮挡或光线'],
    q_handled: ['已到场疏导，现场恢复正常', '已劝离', '已联系 120', '已交失物招领', '已联系家长，孩子已找到'], q_note: ['已电话通知值班长', '交班时继续跟进'],
    newAlert: '新提示', toastReview: '{o} 将 {id} 标记为“{s}”', demoSent: '已模拟一条 #{src} 提示，送入接口', needOfficer: '请先选择值班员身份',
    verifyOk: '✓ 记录链完整：共 {n} 条，末条指纹 {h}…', verifyBad: '✗ 记录链在第 {n} 条处断开', all: '全部', allOfficers: '全部值班员', allActions: '全部操作',
    th_seq: '序号', th_time: '时间', th_officer: '值班员', th_alert: '提示编号', th_action: '操作', th_change: '状态变化', th_note: '说明', th_hash: '指纹',
    login: '开始值班', logoutDone: '已退出值班', sim: '模拟', camLabel: '摄像头',
    tourSteps: [
      ['① 选一条提示', '提示列表汇集了 #01–#09 的全部提示。点高亮的这一条（黄色“待复核”标签 = 还没人处理）。'],
      ['② 地图点位联动', '刚才那条提示在地图上闪烁定位。也可以直接点地图上的圆点选提示，点蓝色方块只看这个摄像头。'],
      ['③ 截图联动', '截图条和大图同步跳到这条提示。点任一缩略图，列表和地图也会跟着走。'],
      ['④ 人工复核', '看图后按“确认 / 误报 / 已处置”。误报和已处置必须写说明。系统从不自动确认或处置。'],
      ['⑤ 处置记录可追溯', '每次按钮都记下谁、何时、改成什么、说明，并带防篡改指纹。点“处置台账”可校验整条记录链。'],
      ['⑥ 实时推送与日报', '点“模拟一条新提示”看新提示实时推到看板；“值班日报”自动统计并可下载 Excel / 打印。'],
    ],
    tourNext: '下一步', tourPrev: '上一步', tourSkip: '跳过', tourDone: '完成', tourStep: '第 {i} / {n} 步',
  },
  en: {
    title: 'Unified Alert Board', subtitle: 'Jiang\'an · Bagong House / Li Huangpi Rd block · alerts from #01–#09', redline: 'AI only raises prompts — no face recognition, no verdicts; a duty officer reviews every one',
    live: 'Live', liveOff: 'Connecting…', menu: 'Menu', officer: 'Officer', demo: '+ Simulate a new alert', report: 'Duty report', audit: 'Audit ledger', guide: 'About', tour: 'Show me how',
    mapTitle: 'Block map', mapHint: 'Schematic, not to scale · tap a dot to pick an alert · tap a square to filter by camera', listTitle: 'Alerts', listHint: 'Newest first', detailTitle: 'Snapshot & review',
    tabMap: 'Map', tabList: 'List', tabDetail: 'Detail', tabReport: 'Report',
    loginTitle: 'Choose duty officer', loginHint: 'No password in the demo. Your name is written into every review and handling record so it can be traced.', loginOther: 'Or type a name', logout: 'End duty', loginOk: 'Start duty', loginErr: 'Pick or type an officer name',
    cancel: 'Cancel', submit: 'Save record', close: 'Close', auditTitle: 'Audit ledger (append-only)', verify: 'Verify chain',
    auditHint: 'Each record carries the fingerprint (SHA-256) of the one before it; editing or deleting any record makes verification fail.',
    k_total: 'Alerts this duty day', k_total_e: 'Received since 08:30 today', k_open: 'Awaiting review', k_open_e: 'No button pressed yet', k_conf: 'Confirmed, open', k_conf_e: 'Confirmed, not yet handled', k_done: 'Handled', k_done_e: 'Confirmed and dealt with', k_fa: 'False alarms', k_fa_e: 'Judged not real from the photo', k_resp: 'Avg response (min)', k_resp_e: 'Received → first button, today',
    f_all: 'All', f_day: 'This duty day', f_48: 'Last 48 h', f_type: 'All types', f_level: 'All levels', f_cam: 'All cameras', clearCam: '× Clear camera filter',
    noAlerts: 'No alerts match the filters', pick: '← Pick an alert in the list, the map or the snapshot strip',
    d_id: 'ID', d_src: 'Source', d_level: 'Level', d_cam: 'Camera', d_time: 'Happened', d_recv: 'Received', d_conf: 'Confidence', d_count: 'People', d_status: 'Status',
    aiNote: 'This is an AI prompt, not a finding. Nothing is confirmed or acted on automatically — a duty officer must look and press a button below.',
    a_confirm: 'Confirm', a_false_alarm: 'False alarm', a_handled: 'Handled', a_note: '+ Add note', a_received: 'Received', a_login: 'Start duty', a_logout: 'End duty',
    history: 'Handling record (who · when · what)', related: 'Other snapshots from this camera', aigc: 'AI-generated · simulated', uploaded: 'Snapshot from sub-system',
    r_confirm: 'Confirm: this alert is real', r_false_alarm: 'Mark as false alarm', r_handled: 'Mark as handled', r_note: 'Add a note',
    r_noteLbl: 'Note (required for false alarm / handled)', r_noteOpt: 'Note (optional)', r_meta: 'Recorded by: {o} · time stamped on save · cannot be edited or deleted afterwards, only appended to',
    r_change: 'This alert was already reviewed as "{s}". Changing the outcome needs a reason.',
    q_confirm: ['Checked photo, send someone', 'Patrol notified', 'Venue security contacted'], q_false_alarm: ['Umbrella / selfie stick', 'Normal squatting / sitting', 'Friends playing / performance', 'Queue / event area', 'Occluded or bad light'],
    q_handled: ['On site, crowd cleared, back to normal', 'Asked to leave', 'Called 120', 'Handed to lost & found', 'Parent contacted, child found'], q_note: ['Shift leader called', 'Follow up at handover'],
    newAlert: 'New alert', toastReview: '{o} marked {id} as "{s}"', demoSent: 'Simulated a #{src} alert through the API', needOfficer: 'Choose a duty officer first',
    verifyOk: '✓ Chain intact: {n} records, last fingerprint {h}…', verifyBad: '✗ Chain broken at record {n}', all: 'All', allOfficers: 'All officers', allActions: 'All actions',
    th_seq: '#', th_time: 'Time', th_officer: 'Officer', th_alert: 'Alert', th_action: 'Action', th_change: 'Status change', th_note: 'Note', th_hash: 'Fingerprint',
    login: 'Start duty', logoutDone: 'Duty ended', sim: 'sim', camLabel: 'Camera',
    tourSteps: [
      ['1 · Pick an alert', 'The list gathers every alert from #01–#09. Tap the highlighted one (yellow "Awaiting review" tag = nobody has handled it yet).'],
      ['2 · Map follows', 'That alert now pulses on the map. You can also tap a dot on the map, or a blue square to see one camera only.'],
      ['3 · Snapshots follow', 'The snapshot strip and the large photo jump to the same alert. Tap any thumbnail and the list and map follow.'],
      ['4 · Human review', 'After looking, press Confirm / False alarm / Handled. False alarm and Handled need a note. The system never confirms or acts by itself.'],
      ['5 · Traceable record', 'Every press records who, when, the new status and the note, with a tamper-evident fingerprint. Open the Audit ledger to verify the chain.'],
      ['6 · Live feed & report', 'Press "Simulate a new alert" to watch it arrive live; "Duty report" builds the daily report with Excel download and print.'],
    ],
    tourNext: 'Next', tourPrev: 'Back', tourSkip: 'Skip', tourDone: 'Done', tourStep: 'Step {i} of {n}',
  },
};
let LANG = (() => { try { return localStorage.getItem('b10-lang') || 'zh'; } catch { return 'zh'; } })();
function t(k, vars) { let s = (I18N[LANG] && I18N[LANG][k]) ?? I18N.zh[k] ?? k; if (vars && typeof s === 'string') for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, b); return s; }
function applyI18n(root = document) {
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
}
function setLang(l) { LANG = l; try { localStorage.setItem('b10-lang', l); } catch {} }
