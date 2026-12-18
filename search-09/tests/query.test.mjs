import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, cnNumber } from '../lib/query.mjs';

const cams = [{ id: 'C01', name: '地铁站出口' }, { id: 'C02', name: '步行街' }, { id: 'C03', name: '十字路口' }, { id: 'C04', name: '公交站' }];
const p = (s) => parseQuery(s, cams);

test('chinese numbers', () => {
  assert.equal(cnNumber('3'), 3); assert.equal(cnNumber('十'), 10); assert.equal(cnNumber('十二'), 12); assert.equal(cnNumber('二十'), 20); assert.equal(cnNumber('两'), 2);
});

test('the order example: afternoon 3 o\'clock onwards', () => {
  const r = p('下午3点后穿红外套、背黑色双肩包的人');
  assert.equal(r.from, '15:00'); assert.equal(r.to, null); assert.equal(r.text, '穿红外套、背黑色双肩包的人');
});

test('open and closed time ranges', () => {
  assert.deepEqual([p('晚上8点以后穿白色衣服的人').from, p('晚上8点以后穿白色衣服的人').text], ['20:00', '穿白色衣服的人']);
  assert.deepEqual([p('下午三点到五点半拉行李箱的人').from, p('下午三点到五点半拉行李箱的人').to], ['15:00', '17:30']);
  assert.deepEqual([p('15:00-17:00 穿黄色上衣的人').from, p('15:00-17:00 穿黄色上衣的人').to], ['15:00', '17:00']);
  assert.deepEqual([p('上午10点前骑自行车的人').from, p('上午10点前骑自行车的人').to], ['06:00', '10:00']);
  assert.deepEqual([p('上午穿蓝色外套的人').from, p('上午穿蓝色外套的人').to], ['06:00', '12:00']);
  assert.deepEqual([p('晚上打伞的人').from, p('晚上打伞的人').to], ['18:00', '23:59']);
});

test('camera by id, number and place name', () => {
  assert.equal(p('C02穿粉色上衣的人').camera, 'C02');
  assert.equal(p('3号摄像头 骑自行车的人').camera, 'C03');
  const r = p('上午在地铁站口穿橙色外套、蓝色牛仔裤的人');
  assert.equal(r.camera, 'C01'); assert.equal(r.from, '06:00'); assert.equal(r.text, '穿橙色外套、蓝色牛仔裤的人');
  assert.equal(p('步行街遛狗的人').text, '遛狗的人');
});

test('request words are removed, plain descriptions untouched', () => {
  assert.equal(p('帮我找一下穿紫色衣服的人的照片').text, '穿紫色衣服的人');
  assert.equal(p('推婴儿车的人').text, '推婴儿车的人');
  assert.equal(p('推婴儿车的人').from, null);
});
