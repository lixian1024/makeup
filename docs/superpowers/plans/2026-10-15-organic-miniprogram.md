# Organic 小程序 V3 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline, task-by-task.

**Goal:** 将 prototype_new 的视觉和四 Tab 核心流程移植到现有原生微信小程序。
**Architecture:** WXML/WXSS + 客户端 beauty 服务 + 独立 beautyV3 云函数。旧服务保留兼容，不部署或发布外部环境。
**Tech Stack:** 微信原生、CloudBase、Node.js 内置测试、现有 DashScope。
**Spec:** docs/superpowers/specs/2026-10-15-organic-miniprogram-design.md

## Global Constraints
- 面部分析/换个发型/试试妆容/生成写真/问题分析；首页入口妆造问题；仅女性；无情侣。
- 服务端积分权威，100积分仅赠一次；不使用本地模拟任务或支付。
- 整体/面部照片按任务免费检查，原图不入报告；不假造定量测量。
- 保留用户其他工作，原地功能分支，不自动发布。

## Review Focus
- 重试和跨页面恢复不得重复扣费或发起两次生成。
- 他人任务、照片和检查凭证不得访问。
- 模板下架/改价，余额不足，AI配置缺失要明确阻止提交。
- 网络超时不把仍在执行的任务判失败；执行租期到期才恢复余额。
- 自定义底栏、安全区和输入键盘在小屏不挡主要按钮。

### Task 1: 服务端 V3 状态与 AI 契约
Files: cloudfunctions/beautyV3/{index,domain,repository,provider,catalog}.js, test/beauty-v3.test.js
Interfaces: account, listTemplates, getTemplate, checkPhoto, createTask, runTask, listTasks, getTask, cancelTask, deleteTask, favorites, profile, feedback, invite, commerce.
- [x] 先测：并发重复请求、原图所有权、余额不足、失败/取消只退款一次、非女性、检查凭证绑定及过期、完整输出验证。
- [x] 实现纯业务引擎与 CloudBase 事务存储、现有供应商适配，测试由失败变通过。

### Task 2: 四 Tab 与完整核心界面
Files: miniprogram/app.*, custom-tab-bar/*, pages/{index,templates,tasks,mine,flow,template,task,center}/*, services/beauty.js, utils/beauty-view.js, assets/organic/*.
Interfaces: 客户端 call(action,data)，任务与模板规范来自 Task 1。
- [x] 先测路由/筛选/确认幂等与客户端错误处理。
- [x] 迁移 Organic 设计，首页模特图+标签；任务选择、原生选图、检查与确认、云端恢复、报告教程和我的子页面。

### Task 3: 文案、数据契约与运行说明
Files: docs/BEAUTY_V3_IMPLEMENTATION.md, package.json, test/geometry_test.py (仅入口命令), README.md.
- [x] 完成配置说明、集合/索引、发布步骤、模板上架契约与目前未开通能力说明。
- [x] 修复 Python 测试发现命令，不修改原有断言。

### Task 4: 验证与独立评审
- [x] npm test、JS语法、WXML编译/路由，开发者工具可用时截图验证。
- [x] 独立最终代码评审，修复重要问题并回归。
- [x] 汇报改动、验证证据和必须外部完成的配置，不声称已发布。
