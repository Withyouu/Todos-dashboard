(() => {
  "use strict";

  const STORAGE_KEY = "withyouu.todos-dashboard.v1";
  const STATUSES = ["doing", "done"];
  const LEGACY_STATUSES = ["todo", ...STATUSES];
  const CATEGORIES = ["routine", "chore"];
  const STATUS_LABELS = { doing: "进行中", done: "已完成" };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const today = localDateString(new Date());
  let tasks = loadTasks();
  let searchTerm = "";
  let tagFilter = "all";
  let draftTags = [];
  let activityExpanded = false;
  const doneExpanded = { routine: false, chore: false };

  function localDateString(date) {
    const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return offsetDate.toISOString().slice(0, 10);
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
  }

  function normalizeTags(tags) {
    if (!Array.isArray(tags)) return [];
    const seen = new Set();
    return tags.filter((tag) => {
      if (typeof tag !== "string") return false;
      const value = tag.trim();
      const key = value.toLocaleLowerCase();
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((tag) => tag.trim());
  }

  function validTask(task) {
    return task && typeof task.id === "string" && typeof task.title === "string"
      && task.title.trim() && LEGACY_STATUSES.includes(task.status)
      && (task.category === undefined || CATEGORIES.includes(task.category))
      && (task.tags === undefined || (Array.isArray(task.tags) && task.tags.every((tag) => typeof tag === "string")))
      && Array.isArray(task.logs)
      && task.logs.every((log) => typeof log.id === "string" && typeof log.date === "string" && typeof log.note === "string");
  }

  function normalizeTask(task) {
    const normalized = {
      ...task,
      status: task.status === "todo" ? "doing" : task.status,
      category: CATEGORIES.includes(task.category) ? task.category : "chore",
      tags: normalizeTags(task.tags),
    };
    delete normalized.priority;
    delete normalized.owner;
    return normalized;
  }

  function loadTasks() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      const normalized = parsed.filter(validTask).map(normalizeTask);
      if (JSON.stringify(parsed) !== JSON.stringify(normalized)) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch (error) {
          console.error("无法迁移旧版待办数据：", error);
          showToast("旧版待办字段迁移失败，数据仍可正常查看。请导出备份后重试。", true);
        }
      }
      return normalized;
    } catch (error) {
      console.error("无法读取本地待办数据：", error);
      return [];
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      render();
      return true;
    } catch (error) {
      console.error("无法保存本地待办数据：", error);
      showToast("保存失败：浏览器存储空间可能已满。请先导出备份。", true);
      return false;
    }
  }

  function makeId() {
    return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function formatDate(dateString, options = { month: "numeric", day: "numeric" }) {
    if (!dateString) return "";
    const date = new Date(`${dateString}T00:00:00`);
    if (Number.isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat("zh-CN", options).format(date);
  }

  function getDueInfo(dateString) {
    if (!dateString) return null;
    const due = new Date(`${dateString}T00:00:00`);
    const now = new Date(`${today}T00:00:00`);
    const days = Math.round((due - now) / 86400000);
    return { days, overdue: days < 0 };
  }

  function visibleTasks(status) {
    const query = searchTerm.trim().toLocaleLowerCase();
    return tasks.filter((task) => {
      if (task.status !== status) return false;
      if (tagFilter !== "all" && !task.tags.includes(tagFilter)) return false;
      return !query || [task.title, task.description, ...task.tags, ...task.logs.map((log) => log.note)]
        .join(" ").toLocaleLowerCase().includes(query);
    }).sort((a, b) => {
      if (a.status === "done") return (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "");
      if (!a.dueDate) return b.dueDate ? 1 : (b.createdAt || "").localeCompare(a.createdAt || "");
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }

  function taskCard(task) {
    const due = getDueInfo(task.dueDate);
    const dueMarkup = task.dueDate
      ? `<span class="due-tag${due?.overdue && task.status !== "done" ? " overdue" : ""}">${due?.overdue && task.status !== "done" ? "逾期 " : "截止 "}${escapeHtml(formatDate(task.dueDate))}</span>`
      : "";
    const description = task.description ? `<p class="task-card-description">${escapeHtml(task.description)}</p>` : "";
    const tagMarkup = task.tags.map((tag) => `<span class="label-tag">${escapeHtml(tag)}</span>`).join("");
    return `<article class="task-card" data-open-task="${escapeHtml(task.id)}" tabindex="0" role="button" aria-label="查看待办：${escapeHtml(task.title)}">
      <h4 class="task-card-title">${escapeHtml(task.title)}</h4>${description}
      <div class="task-meta"><div class="task-tags">${tagMarkup}${dueMarkup}</div></div>
      <div class="task-card-footer"><span>${escapeHtml(STATUS_LABELS[task.status])}</span><span class="task-log-count"><span>◷</span>${task.logs.length} 条记录</span></div>
    </article>`;
  }

  function allTags() {
    return [...new Set(tasks.flatMap((task) => task.tags))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  }

  function renderTagControls() {
    const tags = allTags();
    if (tagFilter !== "all" && !tags.includes(tagFilter)) tagFilter = "all";
    $("#tag-filter").innerHTML = `<option value="all">所有标签</option>${tags.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join("")}`;
    $("#tag-filter").value = tagFilter;
    $("#tag-suggestions").innerHTML = tags.map((tag) => `<option value="${escapeHtml(tag)}"></option>`).join("");
    $("#task-tag-chips").innerHTML = draftTags.map((tag) => `<span class="label-tag">${escapeHtml(tag)}<button type="button" data-remove-tag="${escapeHtml(tag)}" aria-label="移除标签 ${escapeHtml(tag)}">×</button></span>`).join("");
  }

  function addDraftTag() {
    const input = $("#task-tag-input");
    const tag = input.value.trim();
    if (!tag) return;
    if (draftTags.some((current) => current.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      input.value = "";
      return;
    }
    draftTags.push(tag);
    input.value = "";
    renderTagControls();
    input.focus();
  }

  function allLogs() {
    return tasks.flatMap((task) => task.logs.map((log) => ({ ...log, taskId: task.id, taskTitle: task.title })))
      .sort((a, b) => `${b.date}${b.createdAt || ""}`.localeCompare(`${a.date}${a.createdAt || ""}`));
  }

  function activityItem(entry) {
    return `<article class="activity-item"><span class="activity-marker" aria-hidden="true">↗</span><div class="activity-copy">
      <a class="activity-task-link" href="#task-${encodeURIComponent(entry.taskId)}" data-open-task="${escapeHtml(entry.taskId)}"><span>${escapeHtml(entry.taskTitle)}</span><time class="activity-date" datetime="${escapeHtml(entry.date)}">${escapeHtml(formatDate(entry.date, { year: "numeric", month: "numeric", day: "numeric" }))}</time></a>
      <p class="activity-note">${escapeHtml(entry.note)}</p></div></article>`;
  }

  function renderActivity() {
    const logs = allLogs();
    const items = activityExpanded ? logs : logs.slice(0, 4);
    $("#recent-activity").innerHTML = items.length
      ? items.map(activityItem).join("")
      : `<div class="activity-empty">还没有进展记录。打开一条待办，记下第一次确认或进展吧。</div>`;
    $("#view-all-activity").hidden = logs.length <= 4;
    $("#view-all-activity").innerHTML = activityExpanded
      ? '收起记录 <span aria-hidden="true">↑</span>'
      : '查看全部记录 <span aria-hidden="true">→</span>';
  }

  function render() {
    renderTagControls();
    for (const category of CATEGORIES) {
      for (const status of STATUSES) {
        const items = visibleTasks(status).filter((task) => task.category === category);
        const visibleItems = status === "done" && !doneExpanded[category] ? items.slice(0, 3) : items;
        $(`#count-${category}-${status}`).textContent = items.length;
        $(`#list-${category}-${status}`).innerHTML = visibleItems.length
          ? visibleItems.map(taskCard).join("")
          : `<div class="empty-column"><span class="empty-column-mark">＋</span><span>${searchTerm || tagFilter !== "all" ? "没有符合条件的事项" : "还没有事项"}</span></div>`;
        if (status === "done") {
          const toggle = $(`[data-toggle-done="${category}"]`);
          toggle.hidden = items.length <= 3;
          toggle.setAttribute("aria-expanded", String(doneExpanded[category]));
          toggle.innerHTML = doneExpanded[category] ? "收起" : "查看更多";
        }
      }
    }
    renderActivity();
  }

  function showToast(message, isError = false) {
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " error" : ""}`;
    toast.textContent = message;
    $("#toast-region").append(toast);
    window.setTimeout(() => toast.remove(), 3200);
  }

  function openTaskForm(task = null, category = "chore") {
    $("#task-form").reset();
    $("#task-id").value = task?.id || "";
    $("#task-title").value = task?.title || "";
    $("#task-description").value = task?.description || "";
    $("#task-due-date").value = task?.dueDate || "";
    $("#task-status").value = task?.status || "doing";
    $("#task-category").value = task?.category || category;
    draftTags = [...(task?.tags || [])];
    renderTagControls();
    $("#task-modal-title").textContent = task ? "编辑待办" : "新建待办";
    $("#task-modal-eyebrow").textContent = task ? "EDIT TASK" : "NEW TASK";
    $("#task-modal").showModal();
    $("#task-title").focus();
  }

  function openLogForm(task) {
    $("#log-form").reset();
    $("#log-task-id").value = task.id;
    $("#log-task-name").textContent = task.title;
    $("#log-date").value = today;
    $("#log-modal").showModal();
    $("#log-date").focus();
  }

  function openTaskDetail(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    const dueInfo = getDueInfo(task.dueDate);
    const tags = [
      ...task.tags.map((tag) => `<span class="label-tag">${escapeHtml(tag)}</span>`),
      `<span class="due-tag">${escapeHtml(STATUS_LABELS[task.status])}</span>`,
      task.dueDate ? `<span class="due-tag${dueInfo?.overdue && task.status !== "done" ? " overdue" : ""}">${dueInfo?.overdue && task.status !== "done" ? "已逾期 · " : "截止 · "}${escapeHtml(formatDate(task.dueDate, { year: "numeric", month: "long", day: "numeric" }))}</span>` : "",
    ].filter(Boolean).join("");
    const logs = [...task.logs].sort((a, b) => `${b.date}${b.createdAt || ""}`.localeCompare(`${a.date}${a.createdAt || ""}`));
    $("#detail-content").innerHTML = `<div class="detail-header"><div class="detail-header-top"><div><div class="eyebrow"><span class="eyebrow-line"></span>WORK ITEM</div>
      <h2>${escapeHtml(task.title)}</h2>${task.description ? `<p class="detail-description">${escapeHtml(task.description)}</p>` : ""}</div>
      <button class="modal-close" type="button" data-close-modal aria-label="关闭">×</button></div></div>
      <div class="detail-body"><div class="detail-meta">${tags}</div>
      <div class="detail-actions"><button class="small-button" type="button" data-edit-task="${escapeHtml(task.id)}">编辑事项</button><button class="small-button" type="button" data-add-log="${escapeHtml(task.id)}">＋ 记录进展</button>
      <button class="small-button" type="button" data-cycle-status="${escapeHtml(task.id)}">移至${escapeHtml(STATUS_LABELS[STATUSES[(STATUSES.indexOf(task.status) + 1) % STATUSES.length]])}</button><button class="small-button danger" type="button" data-delete-task="${escapeHtml(task.id)}">删除</button></div>
      <div class="timeline-heading"><h3>进展时间线</h3><span>${logs.length} 条记录</span></div>
      <div class="timeline">${logs.length ? logs.map((log) => `<article class="timeline-entry"><time class="timeline-date" datetime="${escapeHtml(log.date)}">${escapeHtml(formatDate(log.date, { year: "numeric", month: "short", day: "numeric" }))}</time><div class="timeline-copy"><p>${escapeHtml(log.note)}</p></div></article>`).join("") : `<div class="timeline-empty">还没有进展记录，点击“记录进展”添加第一条。</div>`}</div></div>`;
    $("#detail-modal").showModal();
  }

  function saveTask(event) {
    event.preventDefault();
    const id = $("#task-id").value;
    const existing = tasks.find((task) => task.id === id);
    const title = $("#task-title").value.trim();
    if (!title) return;
    const task = {
      id: existing?.id || makeId(),
      title,
      description: $("#task-description").value.trim(),
      dueDate: $("#task-due-date").value,
      status: $("#task-status").value,
      category: $("#task-category").value,
      tags: normalizeTags(draftTags),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      logs: existing?.logs || [],
    };
    const previous = tasks;
    tasks = existing ? tasks.map((item) => item.id === id ? task : item) : [task, ...tasks];
    if (!persist()) { tasks = previous; return; }
    $("#task-modal").close();
    showToast(existing ? "待办已更新" : "待办已创建");
  }

  function saveLog(event) {
    event.preventDefault();
    const task = tasks.find((item) => item.id === $("#log-task-id").value);
    const date = $("#log-date").value;
    const note = $("#log-note").value.trim();
    if (!task || !date || !note) return;
    const previous = tasks;
    tasks = tasks.map((item) => item.id === task.id ? {
      ...item,
      updatedAt: new Date().toISOString(),
      logs: [...item.logs, { id: makeId(), date, note, createdAt: new Date().toISOString() }],
    } : item);
    if (!persist()) { tasks = previous; return; }
    $("#log-modal").close();
    $("#detail-modal").close();
    openTaskDetail(task.id);
    showToast("进展记录已保存");
  }

  function deleteTask(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task || !window.confirm(`确定删除“${task.title}”及其全部进展记录吗？此操作无法撤销。`)) return;
    const previous = tasks;
    tasks = tasks.filter((item) => item.id !== id);
    if (!persist()) { tasks = previous; return; }
    $("#detail-modal").close();
    showToast("待办及其记录已删除");
  }

  function cycleStatus(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    const nextStatus = task.status === "doing" ? "done" : "doing";
    const previous = tasks;
    tasks = tasks.map((item) => item.id === id ? { ...item, status: nextStatus, updatedAt: new Date().toISOString() } : item);
    if (!persist()) { tasks = previous; return; }
    openTaskDetail(id);
    showToast(`已移至「${STATUS_LABELS[nextStatus]}」`);
  }

  function exportBackup() {
    const content = JSON.stringify({ format: "withyouu-todos-backup", version: 1, exportedAt: new Date().toISOString(), tasks }, null, 2);
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `事务台备份-${today}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("备份文件已导出");
  }

  async function importBackup(file) {
    try {
      const data = JSON.parse(await file.text());
      const imported = Array.isArray(data) ? data : data?.tasks;
      if (!Array.isArray(imported) || !imported.every(validTask)) throw new Error("文件格式或待办数据无效");
      if (!window.confirm(`备份中有 ${imported.length} 条待办。导入将替换本机当前全部数据，是否继续？建议先导出当前备份。`)) return;
      const previous = tasks;
      tasks = imported.map(normalizeTask);
      if (!persist()) { tasks = previous; return; }
      showToast(`已导入 ${tasks.length} 条待办`);
    } catch (error) {
      console.error("导入待办备份失败：", error);
      showToast(`导入失败：${error.message || "无法读取文件"}`, true);
    } finally {
      $("#import-file").value = "";
    }
  }

  function init() {
    const now = new Date();
    $("#today-label").textContent = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(now);
    $("#board-date").textContent = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" }).format(now);
    render();

    $("#new-task-button").addEventListener("click", () => openTaskForm());
    $$("[data-add-category]").forEach((button) => button.addEventListener("click", () => openTaskForm(null, button.dataset.addCategory)));
    $("#task-form").addEventListener("submit", saveTask);
    $("#log-form").addEventListener("submit", saveLog);
    $("#search-input").addEventListener("input", (event) => { searchTerm = event.target.value; render(); });
    $("#tag-filter").addEventListener("change", (event) => { tagFilter = event.target.value; render(); });
    $("#add-task-tag").addEventListener("click", addDraftTag);
    $("#task-tag-input").addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); addDraftTag(); }
    });
    $("#export-button").addEventListener("click", exportBackup);
    $("#import-button").addEventListener("click", () => $("#import-file").click());
    $("#import-file").addEventListener("change", (event) => { if (event.target.files[0]) importBackup(event.target.files[0]); });
    $("#view-all-activity").addEventListener("click", () => { activityExpanded = !activityExpanded; renderActivity(); });

    document.addEventListener("click", (event) => {
      const target = event.target.closest("[data-close-modal]");
      if (target) { target.closest("dialog").close(); return; }
      const removeTag = event.target.closest("[data-remove-tag]");
      if (removeTag) {
        const tag = removeTag.dataset.removeTag.toLocaleLowerCase();
        draftTags = draftTags.filter((current) => current.toLocaleLowerCase() !== tag);
        renderTagControls();
        return;
      }
      const doneToggle = event.target.closest("[data-toggle-done]");
      if (doneToggle) {
        const category = doneToggle.dataset.toggleDone;
        doneExpanded[category] = !doneExpanded[category];
        render();
        return;
      }
      const openTarget = event.target.closest("[data-open-task]");
      if (openTarget) { event.preventDefault(); openTaskDetail(openTarget.dataset.openTask); return; }
      const edit = event.target.closest("[data-edit-task]");
      if (edit) { const task = tasks.find((item) => item.id === edit.dataset.editTask); $("#detail-modal").close(); openTaskForm(task); return; }
      const addLog = event.target.closest("[data-add-log]");
      if (addLog) { const task = tasks.find((item) => item.id === addLog.dataset.addLog); $("#detail-modal").close(); if (task) openLogForm(task); return; }
      const cycle = event.target.closest("[data-cycle-status]");
      if (cycle) { cycleStatus(cycle.dataset.cycleStatus); return; }
      const remove = event.target.closest("[data-delete-task]");
      if (remove) deleteTask(remove.dataset.deleteTask);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        event.preventDefault();
        $("#search-input").focus();
      }
      if (event.key === "Enter" && event.target.matches(".task-card")) openTaskDetail(event.target.dataset.openTask);
    });
    for (const dialog of $$("dialog")) {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    }
    $("#activity").addEventListener("click", (event) => {
      const link = event.target.closest("[data-open-task]");
      if (link) document.querySelector(".board-section").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch((error) => console.error("离线缓存注册失败：", error)));
    }
  }

  init();
})();
