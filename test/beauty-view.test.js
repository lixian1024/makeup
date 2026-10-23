const test = require("node:test");
const assert = require("node:assert/strict");
const view = require("../miniprogram/utils/beauty-view");
test("template filters combine category and search without mutating catalog", () => {
  const list = [
    {
      id: "1",
      type: "hair",
      name: "空气刘海",
      category: "日常",
      tags: ["韩系"],
    },
    { id: "2", type: "makeup", name: "通勤妆", tags: [] },
  ];
  assert.deepEqual(
    view
      .filterTemplates(list, { type: "hair", search: "韩系" })
      .map((x) => x.id),
    ["1"],
  );
  assert.equal(list.length, 2);
});
test("task filters retain processing tasks and exclude deleted records", () => {
  const list = [
    { id: "1", status: "queued", type: "hair" },
    { id: "2", status: "processing", type: "hair" },
    { id: "3", status: "deleted", type: "makeup" },
    { id: "4", status: "completed", type: "hair" },
  ];
  assert.deepEqual(
    view.filterTasks(list, { status: "active", type: "hair" }).map((x) => x.id),
    ["1", "2"],
  );
  assert.equal(view.filterTasks(list, {}).length, 3);
});
test("pending and failed tasks explain points without showing completed charge", () => {
  assert.equal(
    view.taskView({ status: "queued", cost: 20, type: "hair" }).pointsText,
    "预占 20 积分",
  );
  assert.equal(
    view.taskView({ status: "failed", cost: 20, type: "hair" }).pointsText,
    "已返还 20 积分",
  );
});
test("analysis sections preserve unavailable measurements instead of making sample numbers", () => {
  const sections = view.reportSections({
    overall: { summary: "自然" },
    features: { summary: "柔和", ratios: [], measurementNote: "无法可靠测量" },
    hair: { summary: "蓬松" },
    color: { summary: "冷调倾向" },
  });
  assert.equal(sections.length, 4);
  assert.equal(sections[1].measurementNote, "无法可靠测量");
  assert.deepEqual(sections[1].ratios, []);
});
test('report tabs attach current temporary image links by key without falling back to another module',()=>{
 const sections=view.reportSections({overall:{summary:'观察'},reports:[{key:'hair',imageUrl:'https://storage/hair'},{key:'overall',imageUrl:'https://storage/face'},{key:'features',imageUrl:'https://storage/features'}]});
 assert.deepEqual(sections.map(s=>s.imageUrl),['https://storage/face','https://storage/features','https://storage/hair','']);
 assert.equal(view.reportSections({overall:{summary:'旧报告'}})[0].imageUrl,'');
});
