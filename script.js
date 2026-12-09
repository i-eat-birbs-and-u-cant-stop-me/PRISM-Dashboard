// P.R.I.S.M. Core JavaScript
// This file handles behavior for the dashboard.

const STORAGE_KEY = "prism.todos";
const NOTES_KEY = "prism.notes";
const SCHEDULE_KEY = "prism.schedule";
const PROFILE_KEY = "prism.profile";
const THEME_KEY = "prism.theme";
const LAYOUT_KEY = "prism.layout";
const AI_LAYOUT_CSS_KEY = "prism.aiLayoutCss";
const AI_LAYOUT_ARTWORK_KEY = "prism.aiLayoutArtwork";
const FONT_KEY = "prism.font";
const QUICK_LINKS_KEY = "prism.quickLinks";
const CLASSROOM_TOKEN_KEY = "prism.classroomToken";
const BASIC_THEME_KEY = "prism.basicTheme";
const CLOSED_ASSIGNMENTS_KEY = "prism.closedAssignments";
const TURNED_IN_KEY = "prism.turnedInAssignments";
const KEPT_ASSIGNMENTS_KEY = "prism.keptAssignments";
const TEACHER_API_BASE_URL = window.__PRISM_TEACHER_API_BASE_URL__ || "";
const TEACHER_ACCESS_TOKEN_KEY = "prism.teacherAccessToken";
const GOOGLE_CLIENT_ID = window.__PRISM_GOOGLE_CLIENT_ID__ || "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com";
const GOOGLE_AUTH_ENABLED = window.__PRISM_GOOGLE_AUTH_ENABLED__ === true;
const FONT_STACKS = window.PRISMThemeCss.FONT_STACKS;

function getProfile() {
  const saved = localStorage.getItem(PROFILE_KEY);

  if (!saved) {
    return null;
  }

  try {
    return JSON.parse(saved);
  } catch (error) {
    console.warn("Could not parse saved profile.", error);
    return null;
  }
}

function saveProfile(profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

function setGradeSelectValue(select, grade) {
  if (!select || !grade) {
    return;
  }

  if (![...select.options].some((option) => option.value === grade)) {
    const legacyOption = document.createElement("option");
    legacyOption.value = grade;
    legacyOption.textContent = grade;
    select.appendChild(legacyOption);
  }

  select.value = grade;
}

function getTodos() {
  const saved = localStorage.getItem(STORAGE_KEY);

  if (!saved) {
    return [];
  }

  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed)
      ? parsed.map((item) => ({
          ...item,
          subject: item.subject || "",
          dueDate: typeof item.dueDate === "string" ? item.dueDate : ""
        }))
      : [];
  } catch (error) {
    console.warn("Could not parse saved tasks. Starting fresh.", error);
    return [];
  }
}

function saveTodos(todoItems) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todoItems));
}

function getTurnedInAssignments() {
  try {
    const parsed = JSON.parse(localStorage.getItem(TURNED_IN_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id) : [];
  } catch (error) {
    return [];
  }
}

function getKeptAssignmentIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEPT_ASSIGNMENTS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

// Moves turned-in Classroom assignments (that the user hasn't re-added) out of the list.
function routeTurnedInAssignments(todoItems) {
  const kept = new Set(getKeptAssignmentIds());
  const turnedIn = new Map(getTurnedInAssignments().map((item) => [item.id, item]));
  const active = [];

  todoItems.forEach((item) => {
    if (item.source === "classroom" && item.done && !kept.has(item.id)) {
      turnedIn.set(item.id, item);
    } else {
      active.push(item);
    }
  });

  localStorage.setItem(TURNED_IN_KEY, JSON.stringify([...turnedIn.values()]));
  return active;
}

function renderTurnedInAssignments() {
  const list = document.getElementById("turned-in-assignments-list");
  if (!list) {
    return;
  }

  const turnedIn = getTurnedInAssignments();
  list.innerHTML = "";

  if (!turnedIn.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No turned-in assignments.";
    list.appendChild(empty);
    return;
  }

  turnedIn.forEach((item) => {
    const li = document.createElement("li");
    li.className = "saved-link-item";

    const label = document.createElement("span");
    label.textContent = item.subject ? `${item.text} (${item.subject})` : item.text;

    const add = document.createElement("button");
    add.type = "button";
    add.className = "primary-button";
    add.textContent = "Recover";
    add.addEventListener("click", () => {
      localStorage.setItem(
        TURNED_IN_KEY,
        JSON.stringify(getTurnedInAssignments().filter((entry) => entry.id !== item.id))
      );
      localStorage.setItem(
        KEPT_ASSIGNMENTS_KEY,
        JSON.stringify([...new Set([...getKeptAssignmentIds(), item.id])])
      );
      const todos = getTodos();
      if (!todos.some((todo) => todo.id === item.id)) {
        saveTodos([...todos, item]);
      }
      renderTodos();
      renderTurnedInAssignments();
    });

    li.appendChild(label);
    li.appendChild(add);
    list.appendChild(li);
  });
}

function getClosedAssignments() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CLOSED_ASSIGNMENTS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id) : [];
  } catch (error) {
    return [];
  }
}

function saveClosedAssignments(items) {
  localStorage.setItem(CLOSED_ASSIGNMENTS_KEY, JSON.stringify(items));
}

function renderClosedAssignments() {
  const list = document.getElementById("closed-assignments-list");
  if (!list) {
    return;
  }

  const closed = getClosedAssignments();
  list.innerHTML = "";

  if (!closed.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No closed assignments.";
    list.appendChild(empty);
    return;
  }

  closed.forEach((item) => {
    const li = document.createElement("li");
    li.className = "saved-link-item";

    const label = document.createElement("span");
    label.className = "closed-assignment-label";
    label.textContent = item.subject ? `${item.text} (${item.subject})` : item.text;

    const restore = document.createElement("button");
    restore.type = "button";
    restore.className = "primary-button";
    restore.textContent = "Restore";
    restore.addEventListener("click", () => {
      saveClosedAssignments(getClosedAssignments().filter((entry) => entry.id !== item.id));
      const todos = getTodos();
      if (!todos.some((todo) => todo.id === item.id)) {
        saveTodos([...todos, item]);
      }
      renderTodos();
      renderClosedAssignments();
    });

    li.appendChild(label);
    li.appendChild(restore);
    list.appendChild(li);
  });
}

function formatDueDate(dateString) {
  if (!dateString) {
    return "";
  }

  const date = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric"
  }).format(date);
}

function formatDeadlineDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const deadline = new Date(date);
  deadline.setHours(0, 0, 0, 0);

  if (Number.isNaN(deadline.getTime())) {
    return formatDueDate(dateString);
  }
  if (deadline.getTime() < today.getTime()) {
    return `Overdue · ${formatDueDate(dateString)}`;
  }
  if (deadline.getTime() === today.getTime()) {
    return "Today";
  }
  if (deadline.getTime() === tomorrow.getTime()) {
    return "Tomorrow";
  }

  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).format(date);
}

function renderTaskWidgets(todoItems) {
  const deadlineList = document.getElementById("deadline-list");
  const priorityList = document.getElementById("priority-list");

  if (deadlineList) {
    deadlineList.replaceChildren();
    const datedTasks = todoItems
      .filter((item) => !item.done && item.dueDate && !Number.isNaN(new Date(`${item.dueDate}T00:00:00`).getTime()))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    if (!datedTasks.length) {
      const empty = document.createElement("li");
      empty.className = "empty-widget-message";
      empty.textContent = "No upcoming deadlines.";
      deadlineList.appendChild(empty);
    } else {
      datedTasks.forEach((item) => {
        const row = document.createElement("li");
        const task = document.createElement("span");
        const due = document.createElement("strong");
        task.textContent = item.text;
        task.title = item.text;
        due.textContent = formatDeadlineDate(item.dueDate);
        const dueDate = new Date(`${item.dueDate}T00:00:00`);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (dueDate < today) {
          due.classList.add("overdue");
        }
        row.append(task, due);
        deadlineList.appendChild(row);
      });
    }
  }

  if (priorityList) {
    priorityList.replaceChildren();
    const openTasks = todoItems
      .filter((item) => !item.done)
      .sort((a, b) => {
        if (!a.dueDate) {
          return b.dueDate ? 1 : 0;
        }
        if (!b.dueDate) {
          return -1;
        }
        return a.dueDate.localeCompare(b.dueDate);
      });

    if (!openTasks.length) {
      const empty = document.createElement("li");
      empty.className = "empty-widget-message";
      empty.textContent = "No open tasks.";
      priorityList.appendChild(empty);
      return;
    }

    openTasks.forEach((item) => {
      const row = document.createElement("li");
      const checkbox = document.createElement("input");
      const label = document.createElement("span");

      checkbox.type = "checkbox";
      checkbox.checked = item.done;
      checkbox.setAttribute("aria-label", `Mark task complete: ${item.text}`);
      label.textContent = item.text;
      label.title = item.text;

      checkbox.addEventListener("change", () => {
        if (item.source === "classroom") {
          checkbox.checked = item.done;
          checkbox.disabled = true;
          verifyClassroomSubmission(item).finally(() => {
            checkbox.disabled = false;
          });
          return;
        }

        const updatedTodos = getTodos().map((todo) =>
          todo.id === item.id ? { ...todo, done: checkbox.checked } : todo
        );
        saveTodos(updatedTodos);
        renderTodos();
      });

      row.append(checkbox, label);
      priorityList.appendChild(row);
    });
  }
}

function getSchedule() {
  const saved = localStorage.getItem(SCHEDULE_KEY);
  if (!saved) {
    return [];
  }

  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item.id === "string" && typeof item.time === "string" && typeof item.event === "string")
      : [];
  } catch (error) {
    console.warn("Could not parse the saved schedule.", error);
    return [];
  }
}

function saveSchedule(schedule) {
  localStorage.setItem(SCHEDULE_KEY, JSON.stringify(schedule));
}

function renderSchedule() {
  const schedule = getSchedule().sort((a, b) => a.time.localeCompare(b.time));
  const dashboardList = document.getElementById("schedule-list");
  const settingsList = document.getElementById("schedule-settings-list");

  [dashboardList, settingsList].forEach((list) => {
    if (!list) {
      return;
    }
    list.replaceChildren();

    if (!schedule.length) {
      const empty = document.createElement("li");
      empty.className = "empty-widget-message";
      empty.textContent = list === settingsList
        ? "No activities yet. Add one below."
        : "Add your classes or activities in Settings → Schedule.";
      list.appendChild(empty);
      return;
    }

    schedule.forEach((item) => {
      const row = document.createElement("li");
      const time = document.createElement("span");
      const event = document.createElement("span");
      time.className = "time";
      time.textContent = item.time;
      event.className = "event";
      event.textContent = item.event;
      row.append(time, event);

      if (list === settingsList) {
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "mini-delete";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", `Remove ${item.event} from schedule`);
        removeButton.addEventListener("click", () => {
          saveSchedule(getSchedule().filter((entry) => entry.id !== item.id));
          renderSchedule();
        });
        row.appendChild(removeButton);
      }

      list.appendChild(row);
    });
  });
}

function initializeSchedule() {
  const form = document.getElementById("schedule-form");
  const timeInput = document.getElementById("schedule-time");
  const eventInput = document.getElementById("schedule-event");

  renderSchedule();
  if (!form || !timeInput || !eventInput) {
    return;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const time = timeInput.value;
    const activity = eventInput.value.trim();
    if (!time || !activity) {
      return;
    }

    const schedule = getSchedule();
    schedule.push({
      id: `schedule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      time,
      event: activity
    });
    saveSchedule(schedule);
    renderSchedule();
    form.reset();
  });
}

function setSuggestionsStatus(message) {
  const status = document.getElementById("suggestions-status");
  if (status) {
    status.textContent = message;
  }
}

async function suggestionsApiRequest(path, payload = {}) {
  if (!TEACHER_API_BASE_URL) {
    throw new Error("The suggestions service is not configured for this site.");
  }
  const accessToken = sessionStorage.getItem(TEACHER_ACCESS_TOKEN_KEY);
  if (!accessToken) {
    throw new Error("Sign in with Google to continue.");
  }

  let response;
  try {
    response = await fetch(`${TEACHER_API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error("Could not reach the suggestions service. Check your internet connection and try again.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      sessionStorage.removeItem(TEACHER_ACCESS_TOKEN_KEY);
    }
    throw new Error(result.error || "The suggestions request failed.");
  }
  return result;
}

function renderSuggestions(suggestions, isAdmin) {
  const list = document.getElementById("suggestions-list");
  if (!list) {
    return;
  }
  list.replaceChildren();

  if (!suggestions.length) {
    const empty = document.createElement("li");
    empty.className = "empty-widget-message";
    empty.textContent = isAdmin ? "No suggestions submitted yet." : "You have not sent any suggestions yet.";
    list.appendChild(empty);
    return;
  }

  suggestions.forEach((suggestion) => {
    const item = document.createElement("li");
    item.className = "saved-link-item suggestion-item";

    const content = document.createElement("div");
    content.className = "suggestion-content";
    if (isAdmin) {
      const sender = document.createElement("strong");
      sender.textContent = suggestion.submitterName || suggestion.submitterEmail;
      const email = document.createElement("span");
      email.className = "suggestion-meta";
      email.textContent = suggestion.submitterEmail;
      content.append(sender, email);
    }
    const text = document.createElement("span");
    text.textContent = suggestion.text;
    content.appendChild(text);

    if (suggestion.reply) {
      const reply = document.createElement("p");
      reply.className = "suggestion-reply";
      reply.textContent = `Reply: ${suggestion.reply}`;
      content.appendChild(reply);
    }

    item.appendChild(content);

    if (isAdmin) {
      const replyForm = document.createElement("form");
      replyForm.className = "suggestion-reply-form";
      const replyInput = document.createElement("textarea");
      replyInput.rows = 3;
      replyInput.maxLength = 1000;
      replyInput.placeholder = "Write a reply...";
      replyInput.value = suggestion.reply || "";
      replyInput.required = true;
      const replyButton = document.createElement("button");
      replyButton.type = "submit";
      replyButton.className = "primary-button";
      replyButton.textContent = suggestion.reply ? "Update Reply" : "Reply";
      replyForm.append(replyInput, replyButton);
      replyForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const reply = replyInput.value.trim();
        if (!reply) return;
        replyButton.disabled = true;
        setSuggestionsStatus("Saving reply...");
        try {
          await suggestionsApiRequest("/suggestions/reply", { suggestionId: suggestion.id, reply });
          await loadSuggestions();
        } catch (error) {
          setSuggestionsStatus(error.message);
          replyButton.disabled = false;
        }
      });
      item.appendChild(replyForm);
    }
    list.appendChild(item);
  });
}

async function loadSuggestions() {
  const form = document.getElementById("suggestions-form");
  const authControls = document.getElementById("suggestions-google-auth");
  const heading = document.getElementById("suggestions-list-heading");
  if (!form || !authControls || !heading) return;

  if (!sessionStorage.getItem(TEACHER_ACCESS_TOKEN_KEY)) {
    form.hidden = true;
    authControls.hidden = false;
    heading.textContent = "Your suggestions";
    renderSuggestions([], false);
    setSuggestionsStatus("Sign in with Google to send and view your private suggestions.");
    return;
  }

  setSuggestionsStatus("Loading suggestions...");
  try {
    const result = await suggestionsApiRequest("/suggestions/list");
    const isAdmin = result.isAdmin === true;
    form.hidden = false;
    authControls.hidden = true;
    heading.textContent = isAdmin ? "All suggestions" : "Your suggestions";
    renderSuggestions(Array.isArray(result.suggestions) ? result.suggestions : [], isAdmin);
    setSuggestionsStatus(isAdmin
      ? "You can view and reply to every submitted suggestion."
      : "Only you and the administrator can see your suggestions.");
  } catch (error) {
    form.hidden = true;
    authControls.hidden = false;
    renderSuggestions([], false);
    setSuggestionsStatus(error.message);
  }
}

function initializeSuggestions() {
  const form = document.getElementById("suggestions-form");
  const input = document.getElementById("suggestion-input");
  const signInButton = document.getElementById("suggestions-google-sign-in");

  loadSuggestions();
  signInButton?.addEventListener("click", () => beginGoogleAuthorization("suggestions"));
  if (!form || !input) {
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) {
      return;
    }
    const submitButton = form.querySelector("button[type='submit']");
    if (submitButton) submitButton.disabled = true;
    setSuggestionsStatus("Sending suggestion...");
    try {
      await suggestionsApiRequest("/suggestions/create", { text });
      form.reset();
      await loadSuggestions();
    } catch (error) {
      setSuggestionsStatus(error.message);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });
}

function renderTodos() {
  const todoList = document.getElementById("todo-list");
  const todoItems = getTodos();

  todoList.innerHTML = "";

  if (!todoItems.length) {
    const empty = document.createElement("li");
    empty.className = "empty-widget-message";
    empty.textContent = "No tasks yet. Sync Google Classroom in Settings → Links.";
    todoList.appendChild(empty);
  }

  const groupedItems = todoItems
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const subjectA = a.item.subject || "";
      const subjectB = b.item.subject || "";
      if (subjectA === subjectB) {
        return a.index - b.index;
      }
      if (!subjectA || !subjectB) {
        return subjectA ? -1 : 1;
      }
      return subjectA.localeCompare(subjectB);
    })
    .map((entry) => entry.item);
  let currentGroup = null;

  groupedItems.forEach((item) => {
    const groupName = item.subject || "Other";
    if (groupName !== currentGroup) {
      currentGroup = groupName;
      const heading = document.createElement("li");
      heading.className = "todo-group-heading";
      heading.textContent = groupName;
      todoList.appendChild(heading);
    }

    const li = document.createElement("li");
    li.className = `todo-item ${item.done ? "done" : ""}`;

    const left = document.createElement("div");
    left.className = "todo-left";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "todo-checkbox";
    checkbox.checked = item.done;
    if (item.source === "classroom") {
      checkbox.setAttribute("aria-label", `Check submission status: ${item.text}`);
      checkbox.addEventListener("change", () => {
        checkbox.checked = item.done;
        checkbox.disabled = true;
        verifyClassroomSubmission(item).finally(() => {
          checkbox.disabled = false;
        });
      });
    } else {
      checkbox.addEventListener("change", () => {
        const done = checkbox.checked;
        const currentTodos = getTodos();
        const updatedTodos = currentTodos.map((todo) =>
          todo.id === item.id ? { ...todo, done } : todo
        );
        saveTodos(updatedTodos);
        renderTodos();
      });
    }

    const textWrap = document.createElement("div");
    textWrap.className = "todo-text-wrap";

    const text = document.createElement("span");
    text.className = "todo-text";
    text.textContent = item.text;

    const meta = document.createElement("div");
    meta.className = "todo-meta";

    if (item.dueDate) {
      const due = document.createElement("span");
      due.textContent = `Due ${formatDueDate(item.dueDate)}`;
      meta.appendChild(due);
    }

    if (item.source === "classroom") {
      const submissionStatus = document.createElement("span");
      submissionStatus.className = "classroom-submission-status";
      submissionStatus.textContent = getSubmissionStatusLabel(item.submissionState);
      meta.appendChild(submissionStatus);
    }

    textWrap.appendChild(text);
    if (meta.childNodes.length) {
      textWrap.appendChild(meta);
    }

    if (item.source === "classroom" && (item.description || item.materials?.length)) {
      const details = document.createElement("details");
      details.className = "todo-details";
      const summary = document.createElement("summary");
      summary.className = "todo-details-toggle";
      summary.textContent = item.description ? "Description" : "Materials";
      details.appendChild(summary);

      if (item.description) {
        const description = document.createElement("p");
        description.className = "todo-description";
        description.textContent = item.description;
        details.appendChild(description);
      }

      if (item.materials?.length) {
        const materials = document.createElement("ul");
        materials.className = "todo-materials";
        item.materials.forEach((material) => {
          const materialUrl = getSafeMaterialUrl(material.url);
          if (!materialUrl) {
            return;
          }

          const listItem = document.createElement("li");
          const link = document.createElement("a");
          link.href = materialUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = material.title || materialUrl;
          listItem.appendChild(link);
          materials.appendChild(listItem);
        });
        if (materials.childNodes.length) {
          details.appendChild(materials);
        }
      }

      if (details.childNodes.length > 1) {
        textWrap.appendChild(details);
      }
    }

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "todo-delete";
    deleteButton.textContent = "X";
    deleteButton.setAttribute("aria-label", `Delete task: ${item.text}`);
    deleteButton.addEventListener("click", () => {
      deleteTodos([item.id]);
    });

    left.appendChild(checkbox);
    left.appendChild(textWrap);
    li.appendChild(left);
    if (todoSelectMode) {
      const selectBox = document.createElement("input");
      selectBox.type = "checkbox";
      selectBox.className = "todo-select-box";
      selectBox.checked = selectedTodoIds.has(item.id);
      selectBox.setAttribute("aria-label", `Select task: ${item.text}`);
      selectBox.addEventListener("change", () => {
        if (selectBox.checked) {
          selectedTodoIds.add(item.id);
        } else {
          selectedTodoIds.delete(item.id);
        }
        updateBulkBar();
      });
      li.appendChild(selectBox);
    } else {
      li.appendChild(deleteButton);
    }
    todoList.appendChild(li);
  });

  updateBulkBar();
  renderSubjectFocus(todoItems);
  renderTaskWidgets(todoItems);
}

let todoSelectMode = false;
const selectedTodoIds = new Set();

// Removes tasks; Classroom assignments are also recorded as closed so syncing won't re-add them.
function deleteTodos(ids) {
  const idSet = new Set(ids);
  const todos = getTodos();
  const closedItems = todos.filter((todo) => idSet.has(todo.id) && todo.source === "classroom");
  saveTodos(todos.filter((todo) => !idSet.has(todo.id)));
  if (closedItems.length) {
    const closed = getClosedAssignments().filter((entry) => !idSet.has(entry.id));
    saveClosedAssignments([...closed, ...closedItems]);
    renderClosedAssignments();
  }
  ids.forEach((id) => selectedTodoIds.delete(id));
  renderTodos();
}

function updateBulkBar() {
  const toggle = document.getElementById("todo-select-toggle");
  const selectAll = document.getElementById("todo-select-all");
  const deleteSelected = document.getElementById("todo-delete-selected");
  if (!toggle || !selectAll || !deleteSelected) {
    return;
  }

  const todos = getTodos();
  const existingIds = new Set(todos.map((todo) => todo.id));
  [...selectedTodoIds].forEach((id) => {
    if (!existingIds.has(id)) {
      selectedTodoIds.delete(id);
    }
  });

  toggle.hidden = !todos.length && !todoSelectMode;
  toggle.textContent = todoSelectMode ? "Cancel" : "Select";
  selectAll.hidden = !todoSelectMode;
  deleteSelected.hidden = !todoSelectMode;
  const allSelected = todos.length > 0 && selectedTodoIds.size === todos.length;
  selectAll.textContent = allSelected ? "Deselect all" : "Select all";
  deleteSelected.disabled = selectedTodoIds.size === 0;
  deleteSelected.textContent = selectedTodoIds.size
    ? `Delete selected (${selectedTodoIds.size})`
    : "Delete selected";
}

function initializeBulkDelete() {
  const toggle = document.getElementById("todo-select-toggle");
  const selectAll = document.getElementById("todo-select-all");
  const deleteSelected = document.getElementById("todo-delete-selected");
  if (!toggle || !selectAll || !deleteSelected) {
    return;
  }

  toggle.addEventListener("click", () => {
    todoSelectMode = !todoSelectMode;
    selectedTodoIds.clear();
    renderTodos();
  });
  selectAll.addEventListener("click", () => {
    const todos = getTodos();
    if (selectedTodoIds.size === todos.length) {
      selectedTodoIds.clear();
    } else {
      todos.forEach((todo) => selectedTodoIds.add(todo.id));
    }
    renderTodos();
  });
  deleteSelected.addEventListener("click", () => {
    const ids = [...selectedTodoIds];
    if (!ids.length) {
      return;
    }
    if (!window.confirm(`Delete ${ids.length} selected task${ids.length === 1 ? "" : "s"}?`)) {
      return;
    }
    deleteTodos(ids);
    if (!getTodos().length) {
      todoSelectMode = false;
      updateBulkBar();
    }
  });
}

function formatPoints(points) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(points);
}

function renderSubjectFocus(todoItems = getTodos()) {
  const subjectList = document.getElementById("subject-list");
  if (!subjectList) {
    return;
  }

  const courses = new Map();
  todoItems.forEach((item) => {
    if (item.source !== "classroom" || !item.courseId) {
      return;
    }

    if (!courses.has(item.courseId)) {
      courses.set(item.courseId, {
        name: item.subject || "Google Classroom",
        earnedPoints: 0,
        possiblePoints: 0,
        gradedAssignments: 0
      });
    }

    const course = courses.get(item.courseId);
    const points = Number(item.maxPoints);
    const grade = item.assignedGrade;
    if (Number.isFinite(points) && points > 0 && Number.isFinite(grade)) {
      course.earnedPoints += grade;
      course.possiblePoints += points;
      course.gradedAssignments += 1;
    }
  });

  subjectList.replaceChildren();
  const rows = [...courses.values()]
    .map((course) => ({
      ...course,
      percentage: course.possiblePoints > 0
        ? (course.earnedPoints / course.possiblePoints) * 100
        : null
    }))
    .sort((a, b) => {
      if (a.percentage === null) {
        return b.percentage === null ? a.name.localeCompare(b.name) : 1;
      }
      if (b.percentage === null) {
        return -1;
      }
      return b.percentage - a.percentage || a.name.localeCompare(b.name);
    });

  if (!rows.length) {
    const message = document.createElement("p");
    message.className = "subject-focus-empty";
    message.textContent = "Sync Google Classroom to see your current class grades.";
    subjectList.appendChild(message);
    return;
  }

  rows.forEach((course) => {
    const item = document.createElement("div");
    item.className = "subject-item";

    const topline = document.createElement("div");
    topline.className = "subject-topline";

    const subject = document.createElement("span");
    subject.textContent = course.name;
    const amount = document.createElement("span");
    amount.textContent = course.percentage === null
      ? "No graded work"
      : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(course.percentage)}%`;
    topline.append(subject, amount);

    const progress = document.createElement("div");
    progress.className = "progress-bar";
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", `${course.name} current points grade`);
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    if (course.percentage !== null) {
      progress.setAttribute("aria-valuenow", String(Math.min(course.percentage, 100)));
    } else {
      progress.setAttribute("aria-valuetext", "No graded assignments");
    }
    const fill = document.createElement("span");
    fill.style.width = `${Math.min(course.percentage || 0, 100)}%`;
    progress.appendChild(fill);

    item.append(topline, progress);
    if (course.percentage !== null) {
      const gradeDetails = document.createElement("p");
      gradeDetails.className = "subject-focus-assignment";
      gradeDetails.textContent = `${formatPoints(course.earnedPoints)} of ${formatPoints(course.possiblePoints)} points · ${course.gradedAssignments} graded assignment${course.gradedAssignments === 1 ? "" : "s"}`;
      item.appendChild(gradeDetails);
    }
    subjectList.appendChild(item);
  });
}

function getSubmissionStatusLabel(state) {
  if (state === "TURNED_IN") {
    return "Turned in";
  }
  if (state === "RETURNED") {
    return "Returned";
  }
  return "Not turned in";
}

function isClassroomWorkSubmitted(state) {
  return state === "TURNED_IN" || state === "RETURNED";
}

function getSafeMaterialUrl(value) {
  if (!value) {
    return "";
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch (error) {
    return "";
  }
}

function updateClock() {
  const clockElement = document.getElementById("clock");
  const greetingElement = document.getElementById("greeting");
  const dateElement = document.getElementById("date");

  const now = new Date();
  const timeString = now.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  });

  const dateString = now.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  const hour = now.getHours();
  let greeting = "Good evening";

  if (hour < 12) {
    greeting = "Good morning";
  } else if (hour < 18) {
    greeting = "Good afternoon";
  }

  const profile = getProfile();
  const firstName = profile && profile.name ? profile.name.trim().split(" ")[0] : "student operator";

  if (document.body.dataset.pawNumbers === "true") {
    clockElement.setAttribute("aria-label", timeString);
    const digits = document.createDocumentFragment();
    for (const character of timeString) {
      const span = document.createElement("span");
      span.textContent = character;
      span.setAttribute("aria-hidden", "true");
      if (/\d/.test(character)) span.className = "paw-digit";
      digits.appendChild(span);
    }
    clockElement.replaceChildren(digits);
  } else {
    clockElement.removeAttribute("aria-label");
    clockElement.textContent = timeString;
  }
  greetingElement.textContent = `${greeting}, ${firstName}.`;
  dateElement.textContent = dateString;
}

function loadNotes() {
  return localStorage.getItem(NOTES_KEY) || "";
}

function saveNotes(content) {
  localStorage.setItem(NOTES_KEY, content);
}

function initializeNotes() {
  const notesInput = document.getElementById("notes-input");
  const notesStatus = document.getElementById("notes-status");

  if (!notesInput) {
    return;
  }

  notesInput.value = loadNotes();
  if (notesStatus && notesInput.value) {
    notesStatus.textContent = "Your notes are saved on this device.";
  }
  notesInput.addEventListener("input", (event) => {
    saveNotes(event.target.value);
    if (notesStatus) {
      notesStatus.textContent = "Saved on this device.";
    }
  });
}

function applyProfileToDashboard(profile) {
  const accountName = document.getElementById("account-name");
  const greeting = document.getElementById("greeting");
  const schoolTag = document.getElementById("profile-school-tag");
  const profileNameCard = document.getElementById("profile-name-card");
  const profileSchoolCard = document.getElementById("profile-school-card");
  const profileGradeCard = document.getElementById("profile-grade-card");
  const profileGoalCard = document.getElementById("profile-goal-card");

  if (accountName) {
    const firstName = profile.name ? profile.name.trim().split(" ")[0] : "Student";
    accountName.textContent = firstName;
  }

  if (schoolTag) {
    schoolTag.textContent = profile.school || "School";
  }

  if (profileNameCard) {
    profileNameCard.textContent = profile.name || "Student";
  }

  if (profileSchoolCard) {
    profileSchoolCard.textContent = profile.school || "School";
  }

  if (profileGradeCard) {
    profileGradeCard.textContent = profile.grade || "Grade";
  }

  if (profileGoalCard) {
    profileGoalCard.textContent = profile.goal || "Stay consistent";
  }

  if (greeting) {
    const now = new Date();
    const hour = now.getHours();
    let greetingText = "Good evening";

    if (hour < 12) {
      greetingText = "Good morning";
    } else if (hour < 18) {
      greetingText = "Good afternoon";
    }

    const firstName = profile.name ? profile.name.trim().split(" ")[0] : "student operator";
    greeting.textContent = `${greetingText}, ${firstName}.`;
  }
}

function showDashboard(profile) {
  document.body.classList.add("dashboard-ready");
  applyProfileToDashboard(profile);
  updateClock();

  if (!window.__prismClockInterval) {
    window.__prismClockInterval = setInterval(updateClock, 1000);
  }
}

function hideDashboard() {
  document.body.classList.remove("dashboard-ready");
}

function logoutFromDashboard() {
  localStorage.removeItem(PROFILE_KEY);
  localStorage.removeItem(CLASSROOM_TOKEN_KEY);
  sessionStorage.removeItem(TEACHER_ACCESS_TOKEN_KEY);
  location.reload();
}

function resetProfileFromDashboard() {
  localStorage.removeItem(PROFILE_KEY);
  localStorage.removeItem(CLASSROOM_TOKEN_KEY);
  sessionStorage.removeItem(TEACHER_ACCESS_TOKEN_KEY);

  const profileForm = document.getElementById("profile-form");
  if (profileForm) {
    profileForm.reset();
  }

  location.reload();
}

function decodeJwtPayload(token) {
  const base64Url = token.split(".")[1];
  const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  const json = decodeURIComponent(
    atob(padded)
      .split("")
      .map((char) => `%${`00${char.charCodeAt(0).toString(16)}`.slice(-2)}`)
      .join("")
  );

  return JSON.parse(json);
}

function showAuthMessage(message) {
  const messageElement = document.getElementById("auth-message");

  if (!messageElement) {
    return;
  }

  messageElement.textContent = message;
  messageElement.hidden = !message;
}

function handleGoogleTokenResponse(tokenResponse, purpose) {
  if (!tokenResponse || !tokenResponse.access_token) {
    return;
  }

  showAuthMessage("");

  if (purpose === "classroom") {
    const expiresAt = Date.now() + Number(tokenResponse.expires_in || 3600) * 1000;
    localStorage.setItem(CLASSROOM_TOKEN_KEY, JSON.stringify({
      accessToken: tokenResponse.access_token,
      expiresAt
    }));
    syncClassroomAssignments();
    return;
  }

  sessionStorage.setItem(TEACHER_ACCESS_TOKEN_KEY, tokenResponse.access_token);
  if (purpose === "teacher") {
    loadTeacherPermissions();
    return;
  }
  if (purpose === "suggestions") {
    loadSuggestions();
    return;
  }

  fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: {
      Authorization: `Bearer ${tokenResponse.access_token}`
    }
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Google profile fetch failed: ${response.status}`);
      }
      return response.json();
    })
    .then((payload) => {
      const profile = {
        name: payload.name || payload.given_name || "Google Student",
        school: payload.hd || "Your School",
        grade: "Student",
        goal: "Stay organized and keep momentum with weekly goals.",
        provider: "google",
        email: payload.email || ""
      };

      saveProfile(profile);
      showDashboard(profile);
    })
    .catch((error) => {
      console.error("Google popup login failed.", error);
      showAuthMessage("Couldn't finish signing in with Google. Please try again.");
    });
}

function isGoogleClientConfigured() {
  return Boolean(
    GOOGLE_CLIENT_ID && GOOGLE_CLIENT_ID !== "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com"
  );
}

function createRandomState() {
  if (window.crypto && window.crypto.getRandomValues) {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getOAuthRedirectUri() {
  const directory = window.location.pathname.replace(/[^/]*$/, "");
  return `${window.location.origin}${directory}oauth-callback.html`;
}

function buildGoogleAuthUrl(state, purpose) {
  const scopes = purpose === "classroom"
    ? [
        "https://www.googleapis.com/auth/classroom.courses.readonly",
        "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
        "https://www.googleapis.com/auth/classroom.student-submissions.me.readonly"
      ].join(" ")
    : "openid email profile";
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: getOAuthRedirectUri(),
    response_type: "token",
    scope: scopes,
    prompt: purpose === "classroom" ? "consent select_account" : "select_account",
    include_granted_scopes: "true",
    state
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

// Opens our own popup window, centered on the browser window that opened it
// (not on the monitor), instead of leaving placement up to the browser.
function openCenteredPopup(url, name, width, height) {
  const outerWidth = window.outerWidth || document.documentElement.clientWidth || width;
  const outerHeight = window.outerHeight || document.documentElement.clientHeight || height;
  const screenX = window.screenX || window.screenLeft || 0;
  const screenY = window.screenY || window.screenTop || 0;

  const left = Math.round(screenX + (outerWidth - width) / 2);
  const top = Math.round(screenY + (outerHeight - height) / 2);

  const features = [
    `width=${width}`,
    `height=${height}`,
    `left=${Math.max(left, 0)}`,
    `top=${Math.max(top, 0)}`,
    "popup=1",
    "toolbar=0",
    "menubar=0",
    "location=0",
    "status=0"
  ].join(",");

  return window.open(url, name, features);
}

let expectedAuthState = null;
let authPopup = null;
let authPopupWatcher = null;
let authPurpose = null;

function stopWatchingAuthPopup() {
  if (authPopupWatcher) {
    clearInterval(authPopupWatcher);
    authPopupWatcher = null;
  }
}

function watchAuthPopup() {
  stopWatchingAuthPopup();

  authPopupWatcher = setInterval(() => {
    if (!authPopup || authPopup.closed) {
      stopWatchingAuthPopup();
      expectedAuthState = null;
      authPopup = null;
      authPurpose = null;
    }
  }, 500);
}

function handleGoogleAuthMessage(event) {
  if (event.origin !== window.location.origin) {
    return;
  }

  const data = event.data;
  if (!data || data.source !== "prism-google-auth" || data.state !== expectedAuthState) {
    return;
  }

  stopWatchingAuthPopup();
  const purpose = authPurpose;
  expectedAuthState = null;
  authPopup = null;
  authPurpose = null;

  if (data.error) {
    const message = data.error === "access_denied"
      ? "Google authorization was cancelled."
      : "Google authorization failed. Please try again.";
    if (purpose === "classroom") {
      setClassroomStatus(message);
    } else {
      showAuthMessage(message);
    }
    return;
  }

  if (data.accessToken) {
    handleGoogleTokenResponse({ access_token: data.accessToken }, purpose);
  }
}

function beginGoogleAuthorization(purpose) {
  if (!GOOGLE_AUTH_ENABLED || !isGoogleClientConfigured()) {
    if (purpose === "classroom") {
      setClassroomStatus("Google sign-in is not configured for this site.");
    } else {
      showAuthMessage("Google sign-in is not configured for this local environment. Please continue with the form below.");
      const profileInput = document.getElementById("profile-name");
      if (profileInput) {
        profileInput.focus();
      }
    }
    return;
  }

  authPurpose = purpose;
  expectedAuthState = createRandomState();
  authPopup = openCenteredPopup(
    buildGoogleAuthUrl(expectedAuthState, purpose),
    "prism-google-auth",
    480,
    600
  );

  if (!authPopup) {
    expectedAuthState = null;
    authPurpose = null;
    const message = "Your browser blocked the Google popup. Allow popups for this page and try again.";
    if (purpose === "classroom") {
      setClassroomStatus(message);
    } else {
      showAuthMessage(message);
    }
    return;
  }

  authPopup.focus();
  watchAuthPopup();
}

function handleGoogleLoginClick() {
  showAuthMessage("");
  beginGoogleAuthorization("login");
}

function setClassroomStatus(message) {
  const status = document.getElementById("classroom-status");
  if (status) {
    status.textContent = message;
  }
}

function getClassroomAccessToken() {
  const saved = localStorage.getItem(CLASSROOM_TOKEN_KEY);
  if (!saved) {
    return null;
  }

  try {
    const token = JSON.parse(saved);
    if (!token.accessToken || token.expiresAt <= Date.now() + 30000) {
      localStorage.removeItem(CLASSROOM_TOKEN_KEY);
      return null;
    }
    return token.accessToken;
  } catch (error) {
    localStorage.removeItem(CLASSROOM_TOKEN_KEY);
    return null;
  }
}

async function fetchClassroomPage(url, accessToken) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const result = await response.json();

  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem(CLASSROOM_TOKEN_KEY);
    }
    const error = new Error(result.error?.message || `Classroom API error (${response.status})`);
    error.status = response.status;
    throw error;
  }

  return result;
}

async function fetchAllClassroomItems(url, accessToken) {
  const items = [];
  let pageUrl = new URL(url);

  while (pageUrl) {
    const result = await fetchClassroomPage(pageUrl.toString(), accessToken);
    items.push(...(result.courses || result.courseWork || result.studentSubmissions || []));
    if (result.nextPageToken) {
      pageUrl.searchParams.set("pageToken", result.nextPageToken);
    } else {
      pageUrl = null;
    }
  }

  return items;
}

function getClassroomCourseworkUrl(courseId, courseworkId, collection) {
  return `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/courseWork/${encodeURIComponent(courseworkId)}/${collection}`;
}

async function getClassroomSubmission(courseId, courseworkId, accessToken) {
  const submissionsUrl = new URL(
    getClassroomCourseworkUrl(courseId, courseworkId, "studentSubmissions")
  );
  submissionsUrl.searchParams.set("userId", "me");
  submissionsUrl.searchParams.set("pageSize", "100");
  const submissions = await fetchAllClassroomItems(submissionsUrl.toString(), accessToken);
  return submissions[0] || { state: "NEW" };
}

function normalizeCourseworkMaterials(materials = []) {
  return materials.map((material) => {
    if (material.driveFile?.driveFile) {
      const file = material.driveFile.driveFile;
      return { title: file.title || "Google Drive file", url: file.alternateLink || "" };
    }
    if (material.youtubeVideo) {
      return {
        title: material.youtubeVideo.title || "YouTube video",
        url: material.youtubeVideo.alternateLink || material.youtubeVideo.url || ""
      };
    }
    if (material.link) {
      return { title: material.link.title || material.link.url || "Course link", url: material.link.url || "" };
    }
    if (material.form) {
      return { title: material.form.title || "Google Form", url: material.form.formUrl || "" };
    }
    return null;
  }).filter(Boolean);
}

async function verifyClassroomSubmission(todo) {
  const accessToken = getClassroomAccessToken();
  if (!accessToken) {
    setClassroomStatus("Reconnect Google Classroom to check submission status.");
    return;
  }

  setClassroomStatus(`Checking submission status for "${todo.text}"...`);
  try {
    const submission = await getClassroomSubmission(todo.courseId, todo.courseworkId, accessToken);
    const currentTodos = getTodos();
    const updatedTodos = currentTodos.map((item) => item.id === todo.id
      ? {
          ...item,
          submissionState: submission.state || "NEW",
          assignedGrade: Number.isFinite(submission.assignedGrade)
            ? submission.assignedGrade
            : null,
          done: isClassroomWorkSubmitted(submission.state)
        }
      : item);
    saveTodos(routeTurnedInAssignments(updatedTodos));
    renderTodos();
    renderTurnedInAssignments();
    setClassroomStatus(
      isClassroomWorkSubmitted(submission.state)
        ? `"${todo.text}" is marked ${getSubmissionStatusLabel(submission.state).toLowerCase()} in Google Classroom.`
        : `"${todo.text}" has not been turned in in Google Classroom.`
    );
  } catch (error) {
    console.error("Could not verify Google Classroom submission status.", error);
    if (error.status === 401 || error.status === 403) {
      localStorage.removeItem(CLASSROOM_TOKEN_KEY);
      setClassroomStatus("Reconnect Google Classroom to grant assignment and submission access.");
      const syncButton = document.getElementById("classroom-sync-button");
      if (syncButton) {
        syncButton.textContent = "Reconnect Google Classroom";
      }
    } else {
      setClassroomStatus(`Could not check submission status: ${error.message}`);
    }
  }
}

async function syncClassroomAssignments() {
  const accessToken = getClassroomAccessToken();
  if (!accessToken) {
    setClassroomStatus("Connect Google Classroom to import assignments.");
    return;
  }

  const syncButton = document.getElementById("classroom-sync-button");
  if (syncButton) {
    syncButton.disabled = true;
  }
  setClassroomStatus("Syncing assignments...");

  try {
    const coursesUrl = new URL("https://classroom.googleapis.com/v1/courses");
    coursesUrl.searchParams.set("courseStates", "ACTIVE");
    coursesUrl.searchParams.set("studentId", "me");
    coursesUrl.searchParams.set("pageSize", "100");
    const courses = await fetchAllClassroomItems(coursesUrl.toString(), accessToken);
    const assignments = [];

    for (const course of courses) {
      const courseworkUrl = new URL(
        `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(course.id)}/courseWork`
      );
      courseworkUrl.searchParams.set("courseWorkStates", "PUBLISHED");
      courseworkUrl.searchParams.set("pageSize", "100");
      const coursework = await fetchAllClassroomItems(courseworkUrl.toString(), accessToken);

      for (const work of coursework) {
        const dueDate = work.dueDate
          ? `${work.dueDate.year}-${String(work.dueDate.month).padStart(2, "0")}-${String(work.dueDate.day).padStart(2, "0")}`
          : "";
        const submission = await getClassroomSubmission(course.id, work.id, accessToken);
        const submissionState = submission.state || "NEW";
        assignments.push({
          id: `classroom:${course.id}:${work.id}`,
          text: work.title || "Class assignment",
          subject: course.name || "Google Classroom",
          dueDate,
          maxPoints: Number.isFinite(work.maxPoints) ? work.maxPoints : 0,
          assignedGrade: Number.isFinite(submission.assignedGrade)
            ? submission.assignedGrade
            : null,
          description: work.description || "",
          materials: normalizeCourseworkMaterials(work.materials),
          courseId: course.id,
          courseworkId: work.id,
          submissionState,
          done: isClassroomWorkSubmitted(submissionState),
          source: "classroom",
          assignmentUrl: work.alternateLink || "https://classroom.google.com"
        });
      }
    }

    const priorTodos = getTodos();
    const manualTodos = priorTodos.filter((todo) => todo.source !== "classroom");
    const closedIds = new Set(getClosedAssignments().map((entry) => entry.id));
    const visibleAssignments = assignments.filter((assignment) => !closedIds.has(assignment.id));
    const keptIds = new Set(getKeptAssignmentIds());
    const turnedInCount = visibleAssignments.filter((a) => a.done && !keptIds.has(a.id)).length;
    // Rebuild the turned-in list from this sync so un-submitted work returns to the main list.
    localStorage.setItem(TURNED_IN_KEY, "[]");
    saveTodos(routeTurnedInAssignments([...manualTodos, ...visibleAssignments]));
    renderTodos();
    renderTurnedInAssignments();
    const activeCount = visibleAssignments.length - turnedInCount;
    setClassroomStatus(`Synced ${activeCount} assignment${activeCount === 1 ? "" : "s"} (${turnedInCount} turned in).`);
  } catch (error) {
    console.error("Google Classroom sync failed.", error);
    if (error.status === 401 || error.status === 403) {
      localStorage.removeItem(CLASSROOM_TOKEN_KEY);
      setClassroomStatus("Reconnect Google Classroom to grant assignment and submission access.");
    } else {
      setClassroomStatus(`Sync failed: ${error.message}`);
    }
  } finally {
    if (syncButton) {
      syncButton.disabled = false;
      syncButton.textContent = getClassroomAccessToken()
        ? "Sync Google Classroom"
        : "Reconnect Google Classroom";
    }
  }
}

function initializeClassroomSync() {
  const syncButton = document.getElementById("classroom-sync-button");
  if (!syncButton) {
    return;
  }

  const accessToken = getClassroomAccessToken();
  syncButton.textContent = accessToken
    ? "Sync Google Classroom"
    : "Connect Google Classroom";
  syncButton.addEventListener("click", () => {
    if (getClassroomAccessToken()) {
      syncClassroomAssignments();
    } else {
      setClassroomStatus("Opening Google authorization...");
      beginGoogleAuthorization("classroom");
    }
  });

  if (accessToken) {
    syncClassroomAssignments();
  }
}

function initializeGoogleAuthListener() {
  if (!window.__prismGoogleAuthListenerAdded) {
    window.addEventListener("message", handleGoogleAuthMessage);
    window.__prismGoogleAuthListenerAdded = true;
  }
}

function initializeGoogleLogin() {
  const googleButton = document.getElementById("google-login");
  if (!googleButton) {
    return;
  }

  googleButton.addEventListener("click", handleGoogleLoginClick);
}

function createGoogleProfile() {
  const profile = {
    name: "Google Student",
    school: "Your School",
    grade: "12th Grade",
    goal: "Stay organized and keep momentum with weekly goals.",
    provider: "google"
  };

  saveProfile(profile);
  showDashboard(profile);
}

function openSettings() {
  const dropdown = document.getElementById("settings-dropdown");
  if (!dropdown) {
    return;
  }

  const profile = getProfile();
  if (!profile) {
    return;
  }

  document.getElementById("settings-name").value = profile.name || "";
  document.getElementById("settings-school").value = profile.school || "";
  setGradeSelectValue(document.getElementById("settings-grade"), profile.grade || "");
  document.getElementById("settings-goal").value = profile.goal || "";

  dropdown.classList.remove("hidden");
}

function closeSettings() {
  const dropdown = document.getElementById("settings-dropdown");
  if (!dropdown) {
    return;
  }

  dropdown.classList.add("hidden");
}

function saveSettings(profileUpdate) {
  const currentProfile = getProfile() || {};
  const updatedProfile = {
    ...currentProfile,
    ...profileUpdate,
    provider: currentProfile.provider || "manual"
  };

  saveProfile(updatedProfile);
  applyProfileToDashboard(updatedProfile);
  closeSettings();
}

function applyTheme(themeName) {
  const validThemes = [
    "cyberpunk",
    "violet",
    "sunset",
    "midnight",
    "neon-green",
    "ice-blue"
  ];
  const nextTheme = validThemes.includes(themeName) ? themeName : "cyberpunk";

  document.body.dataset.theme = nextTheme;
  localStorage.setItem(THEME_KEY, nextTheme);

  document.querySelectorAll(".theme-option").forEach((button) => {
    const isActive = button.dataset.theme === nextTheme;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function applyFont(fontName) {
  const nextFont = Object.hasOwn(FONT_STACKS, fontName) ? fontName : "system";
  document.documentElement.style.setProperty("--font-family", FONT_STACKS[nextFont]);
  localStorage.setItem(FONT_KEY, nextFont);

  const fontSelect = document.getElementById("font-choice");
  if (fontSelect) {
    fontSelect.value = nextFont;
  }
}

function applyDashboardLayout(layoutName) {
  const validLayouts = ["balanced", "compact", "spacious", "two-column", "one-column", "schedule-focus"];
  const nextLayout = validLayouts.includes(layoutName) ? layoutName : "balanced";

  document.body.dataset.layout = nextLayout;
  delete document.body.dataset.aiColors;
  localStorage.setItem(LAYOUT_KEY, nextLayout);
  localStorage.removeItem(AI_LAYOUT_CSS_KEY);
  localStorage.removeItem(AI_LAYOUT_ARTWORK_KEY);
  renderThemeArtwork(null);
  document.getElementById("ai-layout-styles")?.remove();
  const shareBlock = document.getElementById("share-theme-block");
  if (shareBlock) {
    shareBlock.hidden = true;
  }

  document.querySelectorAll(".layout-preset").forEach((button) => {
    const isActive = button.dataset.layoutChoice === nextLayout;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });

  applyStoredBasicTheme();
  return nextLayout;
}

function updateBasicThemeSelection() {
  const activeId = localStorage.getItem(BASIC_THEME_KEY);
  document.querySelectorAll(".basic-theme").forEach((button) => {
    const isActive = button.dataset.basicTheme === activeId;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

// Basic themes are colors only, so they are layered over whichever preset layout is active.
function applyStoredBasicTheme() {
  const theme = window.PRISMBasicThemes?.find(localStorage.getItem(BASIC_THEME_KEY));
  let style = document.getElementById("basic-theme-styles");
  if (theme) {
    if (!style) {
      style = document.createElement("style");
      style.id = "basic-theme-styles";
      document.head.appendChild(style);
    }
    style.textContent = theme.css;
    document.body.dataset.aiColors = "true";
  } else {
    style?.remove();
  }
  updateBasicThemeSelection();
}

function applyBasicTheme(themeId) {
  const theme = window.PRISMBasicThemes?.find(themeId);
  if (!theme) {
    return null;
  }

  localStorage.setItem(BASIC_THEME_KEY, theme.id);
  const layout = document.body.dataset.layout;
  applyDashboardLayout(layout === "ai" ? "balanced" : layout);
  return theme;
}

function clearBasicTheme() {
  localStorage.removeItem(BASIC_THEME_KEY);
  document.getElementById("basic-theme-styles")?.remove();
  if (document.body.dataset.layout !== "ai") {
    delete document.body.dataset.aiColors;
  }
  updateBasicThemeSelection();
}

function initializeBasicThemes() {
  const list = document.getElementById("basic-themes-list");
  const status = document.getElementById("basic-themes-status");
  if (!list || !window.PRISMBasicThemes) {
    return;
  }

  const buttons = document.createDocumentFragment();
  window.PRISMBasicThemes.list.forEach((theme) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "basic-theme";
    button.dataset.basicTheme = theme.id;

    const swatch = document.createElement("span");
    swatch.className = "basic-theme-swatch";
    swatch.style.background = `linear-gradient(135deg, ${theme.colors["--bg-1"]} 50%, ${theme.colors["--green"]} 50%)`;
    button.append(swatch, theme.name);

    button.addEventListener("click", () => {
      applyBasicTheme(theme.id);
      if (status) {
        status.textContent = `Applied “${theme.name}”.`;
      }
    });
    buttons.appendChild(button);
  });
  list.replaceChildren(buttons);
  updateBasicThemeSelection();

  const search = document.getElementById("basic-themes-search");
  const empty = document.getElementById("basic-themes-empty");
  search?.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    list.querySelectorAll(".basic-theme").forEach((button) => {
      const matches = button.textContent.toLowerCase().includes(query);
      button.hidden = !matches;
      visible += matches ? 1 : 0;
    });
    if (empty) {
      empty.hidden = visible > 0;
    }
  });
}

function renderThemeArtwork(artwork) {
  const container = document.getElementById("theme-artwork");
  container.replaceChildren();
  document.querySelectorAll(".theme-decoration").forEach((element) => element.remove());
  document.querySelectorAll(".panel-label.has-theme-decoration").forEach((element) => element.classList.remove("has-theme-decoration"));
  delete document.body.dataset.pawNumbers;
  if (artwork) {
    if (artwork.images) {
      const createDecoration = (index) => {
        const image = document.createElement("img");
        image.className = "theme-decoration";
        image.src = `data:image/jpeg;base64,${artwork.images[index]}`;
        if (artwork.animations?.[index] && artwork.animations[index] !== "none") {
          image.dataset.animation = artwork.animations[index];
        }
        image.alt = "";
        image.setAttribute("aria-hidden", "true");
        return image;
      };
      container.appendChild(createDecoration(0));
      document.querySelectorAll(".dashboard-grid .panel-label, .module-grid .panel-label").forEach((label, index) => {
        label.classList.add("has-theme-decoration");
        label.appendChild(createDecoration((index + 1) % artwork.images.length));
      });
      const strip = document.createElement("div");
      strip.className = "theme-decoration theme-decoration-strip";
      strip.setAttribute("aria-hidden", "true");
      for (let index = 0; index < 9; index++) {
        strip.appendChild(createDecoration(index % artwork.images.length));
      }
      document.querySelector(".system-header").after(strip);
    } else if (artwork.image) {
      const image = document.createElement("img");
      image.src = `data:image/jpeg;base64,${artwork.image}`;
      image.alt = "";
      container.appendChild(image);
    } else {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("aria-hidden", "true");
      for (const shape of artwork.shapes) {
        const element = document.createElementNS("http://www.w3.org/2000/svg", shape.type);
        for (const [name, value] of Object.entries(shape)) {
          if (name === "type") continue;
          element.setAttribute(name, name === "points" ? value.map((point) => point.join(",")).join(" ") : String(value));
        }
        svg.appendChild(element);
      }
      container.appendChild(svg);
    }
    if (artwork.pawNumbers) document.body.dataset.pawNumbers = "true";
  }
  updateClock();
}

function applyGeneratedLayoutCss(css, artwork = null) {
  const safeCss = window.PRISMThemeCss.sanitize(css);
  const safeArtwork = window.PRISMThemeCss.sanitizeArtwork(artwork);
  clearBasicTheme();
  localStorage.setItem(AI_LAYOUT_CSS_KEY, safeCss);
  if (safeArtwork) {
    localStorage.setItem(AI_LAYOUT_ARTWORK_KEY, JSON.stringify(safeArtwork));
  } else {
    localStorage.removeItem(AI_LAYOUT_ARTWORK_KEY);
  }
  localStorage.setItem(LAYOUT_KEY, "ai");
  document.body.dataset.layout = "ai";
  if (/--(?:bg-1|bg-2|panel|panel-alt|grid-line|text|muted|green|cyan|pink|warning|shadow-green|shadow-cyan)\s*:/.test(safeCss)) {
    document.body.dataset.aiColors = "true";
  } else {
    delete document.body.dataset.aiColors;
  }
  renderThemeArtwork(safeArtwork);
  const shareBlock = document.getElementById("share-theme-block");
  if (shareBlock) {
    shareBlock.hidden = false;
  }

  let styleElement = document.getElementById("ai-layout-styles");
  if (!styleElement) {
    styleElement = document.createElement("style");
    styleElement.id = "ai-layout-styles";
    document.head.appendChild(styleElement);
  }
  styleElement.textContent = `${safeCss}
@media (max-width: 900px) {
  body[data-layout="ai"] .dashboard-grid { grid-template-columns: 1fr; }
  body[data-layout="ai"] .module-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); column-count: initial; }
  body[data-layout="ai"] .module-grid .panel { grid-column: auto; }
}
@media (max-width: 600px) {
  body[data-layout="ai"] .module-grid { grid-template-columns: 1fr; }
}`;

  document.querySelectorAll(".layout-preset").forEach((button) => {
    button.classList.remove("active");
    button.setAttribute("aria-pressed", "false");
  });
}

async function resizeThemeImages(artwork) {
  if (!artwork?.images) return artwork;
  const images = await Promise.all(artwork.images.map(async (data) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the generated theme graphics.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
  }));
  return window.PRISMThemeCss.sanitizeArtwork({ ...artwork, images });
}

async function generateAiLayoutCss(request) {
  const endpoint = window.__PRISM_LAYOUT_AI_ENDPOINT__;
  if (!endpoint) {
    throw new Error("The shared Groq AI service has not been configured yet.");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request, artworkFormat: "animated-images" })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error || `The shared AI service returned ${response.status}.`);
  }
  if (typeof result.css !== "string") {
    throw new Error("The shared AI service did not return CSS.");
  }
  const artwork = window.PRISMThemeCss.sanitizeArtwork(result.artwork);
  return { css: result.css, artwork: await resizeThemeImages(artwork) };
}

function getSharedThemesUrl() {
  const endpoint = window.__PRISM_LAYOUT_AI_ENDPOINT__;
  if (!endpoint) {
    throw new Error("The shared theme service has not been configured.");
  }
  const url = new URL(endpoint);
  url.pathname = "/themes";
  url.search = "";
  url.hash = "";
  return url.toString();
}

async function sharedThemesRequest(options) {
  const response = await fetch(getSharedThemesUrl(), options);
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error(`The theme service returned an invalid response (${response.status}).`);
  }
  if (!response.ok) {
    throw new Error(result.error || `The theme service returned ${response.status}.`);
  }
  return result;
}

async function loadSharedThemes() {
  const list = document.getElementById("shared-themes-list");
  const status = document.getElementById("shared-themes-status");
  status.textContent = "Loading community themes...";
  try {
    const result = await sharedThemesRequest();
    if (!Array.isArray(result.themes)) {
      throw new Error("The theme service returned an invalid theme list.");
    }
    const items = document.createDocumentFragment();
    let count = 0;
    for (const theme of result.themes) {
      let css;
      let artwork;
      try {
        if (typeof theme.name !== "string") {
          throw new Error("Invalid theme name.");
        }
        css = window.PRISMThemeCss.sanitize(theme.css);
        artwork = window.PRISMThemeCss.sanitizeArtwork(theme.artwork);
      } catch (error) {
        console.warn("A shared theme could not be displayed.", error);
        continue;
      }
      const item = document.createElement("li");
      item.className = "shared-theme-item";
      const name = document.createElement("strong");
      name.textContent = theme.name;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "layout-preset";
      button.textContent = "Apply";
      button.setAttribute("aria-label", `Apply theme ${theme.name}`);
      button.addEventListener("click", async () => {
        try {
          button.disabled = true;
          if (theme.id) {
            const url = new URL(getSharedThemesUrl());
            url.searchParams.set("id", theme.id);
            const response = await fetch(url);
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || `The theme service returned ${response.status}.`);
            applyGeneratedLayoutCss(result.theme?.css, result.theme?.artwork);
          } else {
            applyGeneratedLayoutCss(css, artwork);
          }
          document.getElementById("layout-assistant-status").textContent = `Applied “${theme.name}” in this browser.`;
          status.textContent = `Applied “${theme.name}”.`;
        } catch (error) {
          console.error("Could not apply community theme.", error);
          status.textContent = `Could not apply the theme: ${error.message}`;
        } finally {
          button.disabled = false;
        }
      });
      item.append(name, button);
      items.appendChild(item);
      count++;
    }
    list.replaceChildren(items);
    status.textContent = count ? `${count} community theme${count === 1 ? "" : "s"} available.` : "No community themes are available yet.";
  } catch (error) {
    console.error("Could not load community themes.", error);
    status.textContent = `Could not load community themes: ${error.message}`;
  }
}

function initializeThemeSharing() {
  const form = document.getElementById("share-theme-form");
  const nameInput = document.getElementById("share-theme-name");
  const status = document.getElementById("share-theme-status");
  const submitButton = document.getElementById("share-theme-submit");
  document.getElementById("refresh-shared-themes").addEventListener("click", loadSharedThemes);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const css = localStorage.getItem(AI_LAYOUT_CSS_KEY);
    if (!name || !css) {
      status.textContent = "Create a theme and give it a name before sharing.";
      return;
    }
    submitButton.disabled = true;
    status.textContent = "Sharing your theme...";
    try {
      const safeCss = window.PRISMThemeCss.sanitize(css);
      const savedArtwork = localStorage.getItem(AI_LAYOUT_ARTWORK_KEY);
      const artwork = window.PRISMThemeCss.sanitizeArtwork(savedArtwork ? JSON.parse(savedArtwork) : null);
      await sharedThemesRequest({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, css: safeCss, artwork })
      });
      status.textContent = "Theme shared. It may take a little time to appear in the gallery.";
      nameInput.value = "";
      await loadSharedThemes();
    } catch (error) {
      console.error("Could not share theme.", error);
      status.textContent = `Could not share your theme: ${error.message}`;
    } finally {
      submitButton.disabled = false;
    }
  });
  loadSharedThemes();
}

function initializeLayoutAssistant() {
  const form = document.getElementById("layout-assistant-form");
  const input = document.getElementById("layout-assistant-input");
  const status = document.getElementById("layout-assistant-status");
  const presetButtons = document.querySelectorAll(".layout-preset");

  if (!form || !input || !status) {
    return;
  }

  initializeBasicThemes();

  const storedLayout = localStorage.getItem(LAYOUT_KEY) || "balanced";
  if (storedLayout === "ai") {
    const savedCss = localStorage.getItem(AI_LAYOUT_CSS_KEY);
    if (savedCss) {
      try {
        const savedArtwork = localStorage.getItem(AI_LAYOUT_ARTWORK_KEY);
        applyGeneratedLayoutCss(savedCss, savedArtwork ? JSON.parse(savedArtwork) : null);
      } catch (error) {
        console.warn("Saved AI layout was rejected.", error);
        applyDashboardLayout("balanced");
      }
    } else {
      applyDashboardLayout("balanced");
    }
  } else {
    applyDashboardLayout(storedLayout);
  }

  presetButtons.forEach((button) => {
    button.addEventListener("click", () => {
      applyDashboardLayout(button.dataset.layoutChoice);
      status.textContent = "Applied the selected preset layout.";
    });
  });

  initializeThemeSharing();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const request = input.value.trim();
    if (!request) {
      status.textContent = "Describe the layout or theme you want.";
      return;
    }

    const submitButton = document.getElementById("layout-assistant-submit");
    submitButton.disabled = true;
    status.textContent = "Asking the shared Groq AI service to generate a layout or theme...";

    generateAiLayoutCss(request)
      .then(({ css, artwork }) => {
        applyGeneratedLayoutCss(css, artwork);
        status.textContent = "AI-generated layout or theme applied. It is saved only in this browser and can be replaced with a preset.";
        input.value = "";
      })
      .catch((error) => {
        console.error("AI layout generation failed.", error);
        status.textContent = `Could not apply the AI layout or theme: ${error.message}`;
      })
      .finally(() => {
        submitButton.disabled = false;
      });
  });
}

function getDefaultQuickLinks() {
  return [
    { id: "google", name: "Google", url: "https://www.google.com" },
    { id: "gmail", name: "Gmail", url: "https://www.gmail.com" },
    { id: "canvas", name: "Canvas", url: "https://canvas.instructure.com" },
    { id: "schoology", name: "Schoology", url: "https://www.schoology.com" },
    { id: "github", name: "GitHub", url: "https://www.github.com" }
  ];
}

function isClassroomShortcut(link) {
  try {
    return new URL(link.url).hostname === "classroom.google.com";
  } catch (error) {
    return false;
  }
}

function getQuickLinks() {
  const saved = localStorage.getItem(QUICK_LINKS_KEY);

  if (!saved) {
    return getDefaultQuickLinks();
  }

  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) {
      return getDefaultQuickLinks();
    }
    const filteredLinks = parsed.filter((link) => !isClassroomShortcut(link));
    if (filteredLinks.length !== parsed.length) {
      localStorage.setItem(QUICK_LINKS_KEY, JSON.stringify(filteredLinks));
    }
    return filteredLinks.length ? filteredLinks : getDefaultQuickLinks();
  } catch (error) {
    console.warn("Could not parse quick links.", error);
    return getDefaultQuickLinks();
  }
}

function saveQuickLinks(links) {
  localStorage.setItem(QUICK_LINKS_KEY, JSON.stringify(links.filter((link) => !isClassroomShortcut(link))));
}

function renderQuickLinks() {
  const launchLinks = document.getElementById("launch-links");
  if (!launchLinks) {
    return;
  }

  const links = getQuickLinks();
  launchLinks.innerHTML = "";

  links.forEach((link) => {
    const anchor = document.createElement("a");
    anchor.href = link.url;
    anchor.target = "_blank";
    anchor.rel = "noreferrer";
    anchor.textContent = link.name;
    launchLinks.appendChild(anchor);
  });
}

function renderSavedLinks() {
  const savedLinksList = document.getElementById("saved-links-list");
  if (!savedLinksList) {
    return;
  }

  const links = getQuickLinks();
  savedLinksList.innerHTML = "";

  if (!links.length) {
    const emptyRow = document.createElement("li");
    emptyRow.textContent = "No school links saved yet.";
    savedLinksList.appendChild(emptyRow);
    return;
  }

  links.forEach((link) => {
    const item = document.createElement("li");
    item.className = "saved-link-item";

    const label = document.createElement("span");
    label.textContent = link.name;

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "mini-delete";
    removeButton.textContent = "Remove";
    removeButton.setAttribute("aria-label", `Remove ${link.name}`);
    removeButton.addEventListener("click", () => {
      const filteredLinks = getQuickLinks().filter((entry) => entry.id !== link.id);
      saveQuickLinks(filteredLinks);
      renderQuickLinks();
      renderSavedLinks();
    });

    item.appendChild(label);
    item.appendChild(removeButton);
    savedLinksList.appendChild(item);
  });
}

function initializeQuickLinks() {
  renderQuickLinks();
  renderSavedLinks();

  const linksForm = document.getElementById("links-form");
  if (!linksForm) {
    return;
  }

  linksForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const nameInput = document.getElementById("link-name");
    const urlInput = document.getElementById("link-url");

    if (!nameInput || !urlInput) {
      return;
    }

    const name = nameInput.value.trim();
    const rawUrl = urlInput.value.trim();

    if (!name || !rawUrl) {
      return;
    }

    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const nextLinks = [
      ...getQuickLinks(),
      {
        id: `custom-${Date.now()}`,
        name,
        url: normalizedUrl
      }
    ];

    saveQuickLinks(nextLinks);
    renderQuickLinks();
    renderSavedLinks();
    linksForm.reset();
  });
}

function initializeSettingsNavigation() {
  const menuButtons = document.querySelectorAll(".menu-item");
  const panels = document.querySelectorAll(".settings-panel");

  if (!menuButtons.length || !panels.length) {
    return;
  }

  menuButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const selectedPanel = button.dataset.panel;

      menuButtons.forEach((item) => item.classList.toggle("active", item === button));
      panels.forEach((panel) => {
        panel.classList.toggle("active", panel.dataset.panel === selectedPanel);
      });
      if (selectedPanel === "teacher-controls") {
        loadTeacherPermissions();
      }
      if (selectedPanel === "closed-assignments") {
        renderClosedAssignments();
      }
      if (selectedPanel === "turned-in") {
        renderTurnedInAssignments();
      }
      if (selectedPanel === "suggestions") {
        loadSuggestions();
      }
    });
  });

  const storedTheme = localStorage.getItem(THEME_KEY) || "cyberpunk";
  applyTheme(storedTheme);
  applyFont(localStorage.getItem(FONT_KEY) || "system");
  initializeTeacherPermissions();
  initializeLayoutAssistant();

  document.querySelectorAll(".theme-option").forEach((button) => {
    button.addEventListener("click", () => {
      clearBasicTheme();
      if (document.body.dataset.layout === "ai") {
        applyDashboardLayout("balanced");
      }
      applyTheme(button.dataset.theme);
    });
  });

  const fontSelect = document.getElementById("font-choice");
  if (fontSelect) {
    fontSelect.addEventListener("change", () => {
      applyFont(fontSelect.value);
    });
  }
}

async function teacherApiRequest(path, payload = {}) {
  if (!TEACHER_API_BASE_URL) {
    throw new Error("The teacher permissions service is not configured for this site.");
  }
  const accessToken = sessionStorage.getItem(TEACHER_ACCESS_TOKEN_KEY);
  if (!accessToken) {
    throw new Error("Sign in with Google to continue.");
  }

  let response;
  try {
    response = await fetch(`${TEACHER_API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error("Could not reach the teacher permissions service. Check your internet connection and the site's Worker configuration.");
  }
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error("The teacher permissions service returned an invalid response.");
  }
  if (!response.ok) {
    if (response.status === 401) {
      sessionStorage.removeItem(TEACHER_ACCESS_TOKEN_KEY);
    }
    throw new Error(result.error || "The teacher permissions request failed.");
  }
  return result;
}

function setTeacherPermissionMessage(message) {
  const status = document.getElementById("teacher-permission-message");
  if (status) {
    status.textContent = message;
  }
}

function renderTeacherRequests(requests) {
  const list = document.getElementById("teacher-request-list");
  if (!list) {
    return;
  }
  list.replaceChildren();

  if (!requests.length) {
    const empty = document.createElement("li");
    empty.className = "empty-widget-message";
    empty.textContent = "No pending teacher requests.";
    list.appendChild(empty);
    return;
  }

  requests.forEach((request) => {
    const item = document.createElement("li");
    item.className = "teacher-request-card";
    const details = document.createElement("div");
    const name = document.createElement("strong");
    const email = document.createElement("span");
    const actions = document.createElement("div");
    name.textContent = request.requester_name || "Google user";
    email.textContent = request.requester_email;
    actions.className = "teacher-request-buttons";

    ["approve", "deny"].forEach((decision) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = decision === "approve" ? "teacher-approve-button" : "mini-delete";
      button.textContent = decision === "approve" ? "Approve" : "Deny";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await teacherApiRequest("/teacher/review", {
            userSub: request.user_sub,
            decision
          });
          setTeacherPermissionMessage(
            decision === "approve"
              ? `Teacher access approved for ${request.requester_email}.`
              : `Teacher access denied for ${request.requester_email}.`
          );
          await loadTeacherPermissions();
        } catch (error) {
          button.disabled = false;
          setTeacherPermissionMessage(error.message);
        }
      });
      actions.appendChild(button);
    });

    details.append(name, email);
    item.append(details, actions);
    list.appendChild(item);
  });
}

async function loadTeacherPermissions() {
  const authControls = document.getElementById("teacher-google-auth");
  const requestControls = document.getElementById("teacher-request-actions");
  const adminPanel = document.getElementById("teacher-admin-review");
  if (!authControls || !requestControls || !adminPanel) {
    return;
  }

  if (!sessionStorage.getItem(TEACHER_ACCESS_TOKEN_KEY)) {
    authControls.hidden = false;
    requestControls.hidden = true;
    adminPanel.hidden = true;
    setTeacherPermissionMessage("Sign in with Google to request or manage teacher permissions.");
    return;
  }

  authControls.hidden = true;
  requestControls.hidden = true;
  adminPanel.hidden = true;
  setTeacherPermissionMessage("Checking teacher permissions...");
  try {
    const result = await teacherApiRequest("/teacher/status");
    if (result.isAdmin) {
      setTeacherPermissionMessage("You are signed in as the teacher permissions administrator.");
      adminPanel.hidden = false;
      renderTeacherRequests(result.pendingRequests || []);
      return;
    }
    if (result.isTeacher) {
      setTeacherPermissionMessage("Teacher permissions approved for this Google account.");
      return;
    }
    if (result.request?.status === "pending") {
      setTeacherPermissionMessage("Your teacher access request is waiting for administrator approval.");
      return;
    }

    if (result.request?.status === "denied") {
      setTeacherPermissionMessage("Your previous teacher access request was denied. You may submit another request.");
    } else {
      setTeacherPermissionMessage("This Google account does not have teacher permissions yet.");
    }
    requestControls.hidden = false;
  } catch (error) {
    authControls.hidden = !sessionStorage.getItem(TEACHER_ACCESS_TOKEN_KEY);
    setTeacherPermissionMessage(error.message);
  }
}

function initializeTeacherPermissions() {
  const signInButton = document.getElementById("teacher-google-sign-in");
  const requestButton = document.getElementById("teacher-request-button");
  const refreshButton = document.getElementById("teacher-requests-refresh");

  signInButton?.addEventListener("click", () => {
    beginGoogleAuthorization("teacher");
  });
  requestButton?.addEventListener("click", async () => {
    requestButton.disabled = true;
    setTeacherPermissionMessage("Submitting teacher access request...");
    try {
      await teacherApiRequest("/teacher/request");
      setTeacherPermissionMessage("Request sent. You will be notified after the administrator reviews it.");
      await loadTeacherPermissions();
    } catch (error) {
      setTeacherPermissionMessage(error.message);
    } finally {
      requestButton.disabled = false;
    }
  });
  refreshButton?.addEventListener("click", loadTeacherPermissions);
}

function initializeProfileSetup() {
  const profileForm = document.getElementById("profile-form");
  const existingProfile = getProfile();
  const logoutButton = document.getElementById("logout-button");
  const resetButton = document.getElementById("reset-profile-button");
  const settingsButton = document.getElementById("settings-button");
  const closeSettingsButton = document.getElementById("close-settings");
  const settingsForm = document.getElementById("settings-form");
  const dropdown = document.getElementById("settings-dropdown");

  initializeSettingsNavigation();
  initializeGoogleAuthListener();

  if (logoutButton) {
    logoutButton.addEventListener("click", logoutFromDashboard);
  }

  if (resetButton) {
    resetButton.addEventListener("click", resetProfileFromDashboard);
  }

  if (settingsButton) {
    settingsButton.addEventListener("click", () => {
      const isHidden = dropdown && dropdown.classList.contains("hidden");
      if (isHidden) {
        openSettings();
      } else {
        closeSettings();
      }
    });
  }

  if (closeSettingsButton) {
    closeSettingsButton.addEventListener("click", closeSettings);
  }

  if (dropdown) {
    dropdown.addEventListener("click", (event) => {
      if (event.target === dropdown) {
        closeSettings();
      }
    });
  }

  if (settingsForm) {
    settingsForm.addEventListener("submit", (event) => {
      event.preventDefault();

      saveSettings({
        name: document.getElementById("settings-name").value.trim() || "Student Operator",
        school: document.getElementById("settings-school").value.trim() || "School",
        grade: document.getElementById("settings-grade").value.trim() || "Grade",
        goal: document.getElementById("settings-goal").value.trim() || "Stay consistent."
      });
    });
  }

  if (existingProfile) {
    showDashboard(existingProfile);
    return;
  }

  hideDashboard();

  initializeGoogleLogin();

  profileForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const profile = {
      name: document.getElementById("profile-name").value.trim() || "Student Operator",
      school: document.getElementById("profile-school").value.trim() || "School",
      grade: document.getElementById("profile-grade").value.trim() || "Grade",
      goal: document.getElementById("profile-goal").value.trim() || "Stay consistent.",
      provider: "manual"
    };

    saveProfile(profile);
    showDashboard(profile);
  });
}

function initializeDashboard() {
  initializeProfileSetup();

  // These widgets don't depend on the profile. Wire them up before login too,
  // otherwise the task list, notes and ADD button stay dead after signing in
  // until the page is reloaded.
  renderTodos();
  initializeNotes();
  initializeSchedule();
  initializeSuggestions();
  initializeQuickLinks();
  initializeClassroomSync();
  initializeBulkDelete();

  if (getProfile()) {
    updateClock();

    if (!window.__prismClockInterval) {
      window.__prismClockInterval = setInterval(updateClock, 1000);
    }
  }
}

document.addEventListener("DOMContentLoaded", initializeDashboard);
