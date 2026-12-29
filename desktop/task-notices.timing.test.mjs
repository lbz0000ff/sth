import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { taskNotices } from "./task-notices.mjs";

function createHarness() {
  let focused = false;
  const shown = new Set();
  const tracker = taskNotices({
    focused: () => focused,
    open: () => assert.fail("unexpected open"),
    notify() {
      const note = new EventEmitter();
      note.show = () => {
        assert.ok(!shown.has(note));
        shown.add(note);
      };
      note.close = () => note.emit("close");
      return note;
    },
  });
  return { tracker, shown, setFocused(value) { focused = value; } };
}

function assertShowCount(harness, expected) {
  assert.equal(harness.shown.size, expected);
}

test("0ms 与 100ms 两次新增合并通知：349ms 不发、350ms 只发一次，第二批独立计时", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const harness = createHarness();
  harness.tracker.sync(["baseline"]);
  harness.tracker.sync(["baseline", "task-a"]);
  t.mock.timers.tick(100);
  harness.tracker.sync(["baseline", "task-a", "task-b"]);
  t.mock.timers.tick(249);
  assertShowCount(harness, 0);
  t.mock.timers.tick(1);
  assertShowCount(harness, 1);
  t.mock.timers.tick(100);
  harness.tracker.sync(["baseline", "task-a", "task-b", "task-c"]);
  t.mock.timers.tick(349);
  assertShowCount(harness, 1);
  t.mock.timers.tick(1);
  assertShowCount(harness, 2);
});

test("到期前已读取消通知，再次新增重新独立计时并发送", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const harness = createHarness();
  harness.tracker.sync(["baseline"]);
  harness.tracker.sync(["baseline", "task-a"]);
  t.mock.timers.tick(100);
  harness.tracker.sync(["baseline"]);
  t.mock.timers.tick(100);
  harness.tracker.sync(["baseline", "task-a"]);
  t.mock.timers.tick(149);
  assertShowCount(harness, 0);
  t.mock.timers.tick(1);
  assertShowCount(harness, 0);
  t.mock.timers.tick(199);
  assertShowCount(harness, 0);
  t.mock.timers.tick(1);
  assertShowCount(harness, 1);
});

test("等待期间获焦时静默 flush，失焦后同一快照不补发，真正新增仍可发送", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const harness = createHarness();
  harness.tracker.sync(["baseline"]);
  harness.tracker.sync(["baseline", "task-a"]);
  t.mock.timers.tick(100);
  harness.setFocused(true);
  t.mock.timers.tick(249);
  assertShowCount(harness, 0);
  t.mock.timers.tick(1);
  assertShowCount(harness, 0);
  harness.setFocused(false);
  t.mock.timers.tick(1000);
  assertShowCount(harness, 0);
  harness.tracker.sync(["baseline", "task-a"]);
  t.mock.timers.tick(349);
  assertShowCount(harness, 0);
  t.mock.timers.tick(1);
  assertShowCount(harness, 0);
  harness.tracker.sync(["baseline", "task-a", "task-b"]);
  t.mock.timers.tick(349);
  assertShowCount(harness, 0);
  t.mock.timers.tick(1);
  assertShowCount(harness, 1);
});
