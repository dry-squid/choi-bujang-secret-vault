// 조회 폭주 탐지는 회수 자체를 수행하지 않고 회수 제안만 반환합니다.
const WINDOW_MS = 10 * 60 * 1000;
const BURST_THRESHOLD = 120;

export function detect(events) {
  if (!Array.isArray(events)) throw new TypeError('invalid_detection_events');
  const bySubject = new Map();
  for (const event of events) {
    if (!event || typeof event !== 'object' || event.method !== 'GET') continue;
    const subject = event.identity?.sub;
    const timestamp = Date.parse(event.at);
    if (typeof subject !== 'string' || !subject.trim() || !Number.isFinite(timestamp)) continue;
    const list = bySubject.get(subject) || [];
    list.push(timestamp);
    bySubject.set(subject, list);
  }

  for (const [subject, timestamps] of bySubject) {
    timestamps.sort((a, b) => a - b);
    let left = 0;
    for (let right = 0; right < timestamps.length; right += 1) {
      while (timestamps[right] - timestamps[left] > WINDOW_MS) left += 1;
      const count = right - left + 1;
      if (count > BURST_THRESHOLD) {
        return { action: 'propose_revocation', reasonCode: 'burst_read', subject };
      }
    }
  }
  return { action: 'observe' };
}
