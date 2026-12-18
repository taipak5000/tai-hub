/* ================================================================
   🛡 保存の見張り（js/storage-guard.js）を一時的に止めるための旗。
   自動バックアップから戻す・引継ぎや書き出しファイルを取り込む時は、直前の状態を別に退避してから
   まとめて書き換えるので、その間は「保存が大きく減った」として退避を重ねない。
   見張り本体と auto-backup.js の両方から使うため、循環しないよう小さなファイルに分けてある。
   ================================================================ */
let pausedUntil = 0;
export function pauseStorageGuard(ms = 15000) { pausedUntil = Math.max(pausedUntil, Date.now() + ms); }
export function isStorageGuardPaused() { return Date.now() < pausedUntil; }
