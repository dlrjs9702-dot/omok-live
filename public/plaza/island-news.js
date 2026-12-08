// 1.10.483 「✨ 새로 생겼어요」 (결정 246~248): what is new on the island -- shown in 「오늘 알림」 for 7 days from `from`, newest
// first, at most 3. go: { place } (an IslandCalendar.PLACES key: the arrow there) or { open } (a window). Browser only.
(function (root) {
  const NEWS = [
    { id: 'xmas-tree-483', title: '🎄 광장 트리 꾸미기', line: '', go: { place: 'tree' }, from: '2026-12-10' },
  ];
  const DAYS = 7;
  const current = (day) => NEWS.filter((n) => n.from <= day && Date.parse(`${day}T00:00:00Z`) - Date.parse(`${n.from}T00:00:00Z`) < DAYS * 86400000).sort((a, b) => (a.from < b.from ? 1 : -1)).slice(0, 3);
  root.IslandNews = { NEWS, DAYS, current };
}(typeof self !== 'undefined' ? self : this));
