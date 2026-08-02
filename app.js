// ============================================================
// Docket — client-side task manager
// State-driven rendering, full CRUD, localStorage persistence,
// filtering, and delegated event listeners throughout.
// ============================================================
(function () {
  "use strict";

  var STORAGE_KEY = "docket.tasks.v1";
  var COUNTER_KEY = "docket.counter.v1";
  var FILTER_KEY = "docket.filter.v1";

  /* ---------------------------------------------------------
     State
     Single source of truth. Every mutation goes through these
     helpers, which persist to localStorage and re-render.
  --------------------------------------------------------- */
  var state = {
    tasks: loadTasks(),
    filter: loadFilter()
  };

  function loadTasks() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function loadFilter() {
    try {
      var stored = window.localStorage.getItem(FILTER_KEY);
      return stored === "active" || stored === "completed" ? stored : "all";
    } catch (err) {
      return "all";
    }
  }

  function nextEntryNumber() {
    var n = 1;
    try {
      n = parseInt(window.localStorage.getItem(COUNTER_KEY), 10) || 1;
    } catch (err) { /* ignore, default to 1 */ }
    try {
      window.localStorage.setItem(COUNTER_KEY, String(n + 1));
    } catch (err) { /* localStorage unavailable — numbering still works this session */ }
    return n;
  }

  function persistTasks() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
    } catch (err) { /* storage full or unavailable — state still holds in memory */ }
  }

  function persistFilter() {
    try {
      window.localStorage.setItem(FILTER_KEY, state.filter);
    } catch (err) { /* non-critical */ }
  }

  /* ---------------------------------------------------------
     CRUD operations
  --------------------------------------------------------- */
  function createTask(text) {
    var trimmed = text.trim();
    if (!trimmed) return;

    state.tasks.push({
      id: "t" + Date.now() + Math.random().toString(16).slice(2),
      entryNo: nextEntryNumber(),
      text: trimmed,
      completed: false,
      createdAt: Date.now(),
      // Fixed per-entry tilt for the "stamped" look — rolled once,
      // stored, and reused on every render so it never changes.
      tilt: (Math.random() * 1.6 - 0.8).toFixed(2)
    });

    persistTasks();
    render();
  }

  function updateTaskText(id, newText) {
    var trimmed = newText.trim();
    var task = findTask(id);
    if (!task) return;

    if (!trimmed) {
      deleteTask(id);
      return;
    }

    task.text = trimmed;
    persistTasks();
    render();
  }

  function toggleTask(id) {
    var task = findTask(id);
    if (!task) return;
    task.completed = !task.completed;
    persistTasks();
    render();
  }

  function deleteTask(id) {
    state.tasks = state.tasks.filter(function (t) { return t.id !== id; });
    persistTasks();
    render();
  }

  function clearCompleted() {
    state.tasks = state.tasks.filter(function (t) { return !t.completed; });
    persistTasks();
    render();
  }

  function findTask(id) {
    for (var i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i].id === id) return state.tasks[i];
    }
    return null;
  }

  function setFilter(filter) {
    state.filter = filter;
    persistFilter();
    render();
  }

  function visibleTasks() {
    if (state.filter === "active") {
      return state.tasks.filter(function (t) { return !t.completed; });
    }
    if (state.filter === "completed") {
      return state.tasks.filter(function (t) { return t.completed; });
    }
    return state.tasks;
  }

  /* ---------------------------------------------------------
     DOM references
  --------------------------------------------------------- */
  var form = document.getElementById("add-form");
  var input = document.getElementById("new-entry");
  var list = document.getElementById("task-list");
  var template = document.getElementById("task-template");
  var emptyState = document.getElementById("empty-state");
  var itemsLeftEl = document.getElementById("items-left");
  var clearBtn = document.getElementById("clear-completed");
  var listStatus = document.getElementById("list-status");
  var filterTabs = Array.prototype.slice.call(document.querySelectorAll(".filter-tab"));
  var countAll = document.getElementById("count-all");
  var countActive = document.getElementById("count-active");
  var countCompleted = document.getElementById("count-completed");

  /* ---------------------------------------------------------
     Rendering
     The list is fully rebuilt from state each time. Simple,
     predictable, and fast enough for a task list of this size.
  --------------------------------------------------------- */
  function render() {
    var tasks = visibleTasks();
    list.innerHTML = "";

    tasks.forEach(function (task) {
      var node = template.content.firstElementChild.cloneNode(true);
      node.dataset.id = task.id;
      node.style.setProperty("--tilt", task.tilt + "deg");
      if (task.completed) node.classList.add("is-complete");

      var stampBtn = node.querySelector(".stamp");
      stampBtn.setAttribute("aria-pressed", String(task.completed));
      stampBtn.setAttribute(
        "aria-label",
        task.completed ? "Mark entry as not done" : "Mark entry as done"
      );

      node.querySelector(".task-entry-no").textContent = "#" + String(task.entryNo).padStart(3, "0");

      var textEl = node.querySelector(".task-text");
      textEl.textContent = task.text;

      var editInput = node.querySelector(".task-edit-input");
      editInput.value = task.text;

      list.appendChild(node);
    });

    // Empty state
    if (tasks.length === 0) {
      emptyState.hidden = false;
      emptyState.textContent = emptyMessage(state.filter);
    } else {
      emptyState.hidden = true;
    }

    // Counts
    var total = state.tasks.length;
    var activeCount = state.tasks.filter(function (t) { return !t.completed; }).length;
    var completedCount = total - activeCount;

    countAll.textContent = String(total);
    countActive.textContent = String(activeCount);
    countCompleted.textContent = String(completedCount);

    itemsLeftEl.textContent = activeCount === 1 ? "1 item left" : activeCount + " items left";
    clearBtn.disabled = completedCount === 0;

    // Filter tab visual state
    filterTabs.forEach(function (tab) {
      var isActive = tab.dataset.filter === state.filter;
      tab.setAttribute("aria-selected", String(isActive));
    });

    listStatus.textContent =
      "Showing " + tasks.length + " " + state.filter + " " +
      (tasks.length === 1 ? "entry" : "entries") + ".";
  }

  function emptyMessage(filter) {
    if (filter === "active") return "Nothing pending — docket's clear.";
    if (filter === "completed") return "No completed entries yet.";
    return "No entries yet. Add your first one above.";
  }

  /* ---------------------------------------------------------
     Inline editing
  --------------------------------------------------------- */
  function beginEdit(li) {
    var textEl = li.querySelector(".task-text");
    var editInput = li.querySelector(".task-edit-input");

    textEl.hidden = true;
    editInput.hidden = false;
    editInput.value = textEl.textContent;
    editInput.focus();
    editInput.setSelectionRange(editInput.value.length, editInput.value.length);
  }

  function commitEdit(li) {
    var editInput = li.querySelector(".task-edit-input");
    var textEl = li.querySelector(".task-text");
    if (editInput.hidden) return; // already committed (avoids double-fire on Enter+blur)

    editInput.hidden = true;
    textEl.hidden = false;
    updateTaskText(li.dataset.id, editInput.value);
  }

  function cancelEdit(li) {
    var editInput = li.querySelector(".task-edit-input");
    var textEl = li.querySelector(".task-text");
    editInput.hidden = true;
    textEl.hidden = false;
  }

  /* ---------------------------------------------------------
     Event wiring
     One listener per event type on the list container, using
     delegation to handle every task row — including ones that
     don't exist yet at page load.
  --------------------------------------------------------- */
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    createTask(input.value);
    input.value = "";
    input.focus();
  });

  filterTabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      setFilter(tab.dataset.filter);
    });
  });

  clearBtn.addEventListener("click", clearCompleted);

  list.addEventListener("click", function (event) {
    var li = event.target.closest(".task");
    if (!li) return;
    var id = li.dataset.id;

    if (event.target.closest(".stamp")) {
      toggleTask(id);
    } else if (event.target.closest(".delete-btn")) {
      deleteTask(id);
    } else if (event.target.closest(".edit-btn")) {
      beginEdit(li);
    }
  });

  list.addEventListener("dblclick", function (event) {
    var textEl = event.target.closest(".task-text");
    if (!textEl) return;
    beginEdit(textEl.closest(".task"));
  });

  // Keyboard: Enter opens edit mode when a task-text span is focused
  list.addEventListener("keydown", function (event) {
    var li = event.target.closest(".task");
    if (!li) return;

    if (event.target.classList.contains("task-text") && event.key === "Enter") {
      event.preventDefault();
      beginEdit(li);
    }

    if (event.target.classList.contains("task-edit-input")) {
      if (event.key === "Enter") {
        event.preventDefault();
        commitEdit(li);
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelEdit(li);
      }
    }
  });

  list.addEventListener(
    "focusout",
    function (event) {
      if (!event.target.classList.contains("task-edit-input")) return;
      var li = event.target.closest(".task");
      if (li) commitEdit(li);
    },
    true
  );

  // Initial paint
  render();
})();
