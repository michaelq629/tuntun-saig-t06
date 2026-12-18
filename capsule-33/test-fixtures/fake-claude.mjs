#!/usr/bin/env node
// Stand-in for `claude -p --output-format json "<prompt>"` in tests. First draft paraphrases everything (≈0% own words);
// when the prompt carries the measured-% correction, it answers with a letter that quotes the person's key phrases.
const prompt = process.argv[process.argv.length - 1];
const fixed = prompt.includes("原话占比") && prompt.includes("要求 40%～75%");
const letter = fixed
  ? "致2036年的我：\n\n这封信只想问你一句：你带她去新疆了吗？我一直把它往后放，总觉得还有时间。\n\n今天在武汉光谷的黑客松现场，楼下的热干面已经凉了。我想起我妈，她一直说想去新疆看雪，我却只会回她以后再说。\n\n所以这次我先替你答应下来：别再说等忙完这阵了。"
  : "致2036年的我：\n\n我在一座城市里忙着工作，饭也顾不上吃。家里有人一直在等我兑现一个承诺，可我总在推迟。\n\n希望你已经做到了，不要再拖了，好好陪伴家人。";
process.stdout.write(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify({ title: "测试", letter, image_prompt: "a bowl of noodles" }), total_cost_usd: 0 }));
