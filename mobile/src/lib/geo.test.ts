import { trackMetrics } from '@/lib/geo';

import { fixes } from '../../test/app';

const at = (minutes: number) => Date.parse(fixes(1, minutes)[0].timestampUtc);

test('moving time counts each segment, and the open one up to now while recording', () => {
  const segments = [fixes(11), fixes(6, 30)]; // 0–10 min, paused, 30–35 min

  expect(trackMetrics(segments, at(40)).movingSeconds).toBe((10 + 10) * 60);
  expect(trackMetrics(segments).movingSeconds).toBe((10 + 5) * 60);
});

test('while paused, moving time does not grow however late the screen redraws', () => {
  const segments = [fixes(11)];
  expect(trackMetrics(segments).movingSeconds).toBe(10 * 60);
  expect(trackMetrics(segments, undefined).movingSeconds).toBe(10 * 60);
});

test('distance follows the fixes and small elevation wobbles are not counted as climbing', () => {
  const flat = fixes(3).map((p, i) => ({ ...p, elevation: 1000 + (i % 2) * 2 })); // ±2 m noise
  const metrics = trackMetrics([flat]);

  expect(metrics.distanceMeters).toBeCloseTo(222.4, 0); // 2 × 0.001° of latitude
  expect(metrics.elevationGainMeters).toBe(0);
  expect(trackMetrics([fixes(3)]).elevationGainMeters).toBe(10); // +5 m per fix
});
