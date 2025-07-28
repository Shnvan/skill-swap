// ========== PAGE NAVIGATION HELPERS ==========
function goToVerification() {
  window.location.href = "verification.html";
}

function goToDashboard() {
  window.location.href = "dashboard.html";
}

// ========== VALIDATION ==========
function validatePUPEmail(emailInput, errorElement) {
  const emailValue = emailInput.value.trim();
  const isValid = emailValue.endsWith("@iskolarngbayan.pup.edu.ph");

  emailInput.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);

  return isValid;
}

function validateName(inputElement, errorElement) {
  const value = inputElement.value.trim();
  const isValid = /^[a-zA-Z\s]+$/.test(value);

  inputElement.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);

  return isValid;
}

function validateCheckboxes(cb1, cb2, errorElement) {
  const isChecked = cb1.checked && cb2.checked;
  errorElement.classList.toggle("hidden", isChecked);
  return isChecked;
}

// ========== BACKEND HELPERS ==========
async function emailExists(email) {
  try {
    const res = await fetch("http://127.0.0.1:8000/users/");
    const data = await res.json();
    return data.items?.some((user) => user.email === email);
  } catch (err) {
    console.error("Error checking email:", err);
    return false;
  }
}

async function fetchUserIdAndStore(email) {
  try {
    const res = await fetch(`http://127.0.0.1:8000/users/by-email/${email}`);
    const data = await res.json();
    localStorage.setItem("user_id", data.id);
    console.log("✅ User ID stored:", data.id);
  } catch (err) {
    console.error("❌ Error getting user ID:", err.message);
    alert("Could not get user info. Try again.");
  }
}

// ========== DOMContentLoaded ==========
document.addEventListener("DOMContentLoaded", () => {
  const emailInput = document.getElementById("email");
  const emailError = document.getElementById("email-error");
  const emailExistsError = document.getElementById("email-exists");

  const loginBtn = document.getElementById("login-btn");
  const signupBtn = document.getElementById("signup-btn");
  const verifyBtn = document.getElementById("verify-btn");

  // === LOGIN ===
  if (loginBtn) {
    loginBtn.addEventListener("click", async () => {
      const email = emailInput.value.trim();
      if (!validatePUPEmail(emailInput, emailError)) return;

      const exists = await emailExists(email);
      if (exists) {
        localStorage.setItem("login_email", email);
        goToVerification();
      } else {
        emailInput.classList.add("input-error");
        emailExistsError.classList.remove("hidden");
      }
    });
  }

  // === SIGNUP ===
  if (signupBtn) {
    signupBtn.addEventListener("click", async () => {
      const firstName = document.getElementById("firstName");
      const lastName = document.getElementById("lastName");
      const fnameError = document.getElementById("fname-error");
      const lnameError = document.getElementById("lname-error");
      const cb1 = document.getElementById("checkbox1");
      const cb2 = document.getElementById("checkbox2");
      const checkboxError = document.getElementById("checkbox-error");

      const valid =
        validatePUPEmail(emailInput, emailError) &&
        validateName(firstName, fnameError) &&
        validateName(lastName, lnameError) &&
        validateCheckboxes(cb1, cb2, checkboxError);

      if (!valid) return;

      const email = emailInput.value.trim();
      if (await emailExists(email)) {
        emailInput.classList.add("input-error");
        emailExistsError.classList.remove("hidden");
        return;
      }

      const fullName = `${firstName.value.trim()} ${lastName.value.trim()}`;
      localStorage.setItem("signup_full_name", fullName);
      localStorage.setItem("signup_email", email);
      goToVerification();
    });
  }

  // === VERIFICATION ===
  if (verifyBtn) {
    const errorBox = document.getElementById("signup-error");

    verifyBtn.addEventListener("click", async () => {
      const fullName = localStorage.getItem("signup_full_name");
      const signupEmail = localStorage.getItem("signup_email");
      const loginEmail = localStorage.getItem("login_email");
      const email = signupEmail || loginEmail;

      if (!email) {
        errorBox.textContent = "❌ Missing data. Start again.";
        errorBox.classList.remove("hidden");
        return;
      }

      if (signupEmail && fullName) {
        try {
          const res = await fetch("http://127.0.0.1:8000/users/", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ full_name: fullName, email, skill: "N/A" }),
          });
          if (!res.ok) throw new Error("Signup failed");

          localStorage.removeItem("signup_full_name");
          localStorage.removeItem("signup_email");
        } catch (err) {
          errorBox.textContent = `❌ ${err.message}`;
          errorBox.classList.remove("hidden");
          return;
        }
      }

      await fetchUserIdAndStore(email);
      localStorage.removeItem("login_email");
      goToDashboard();
    });
  }

  // === EMAIL LIVE VALIDATION ===
  if (emailInput) {
    emailInput.addEventListener("input", () => {
      validatePUPEmail(emailInput, emailError);
      emailExistsError?.classList.add("hidden");
    });
  }

  // === DASHBOARD AUTOLOAD ===
  const mainContainer = document.getElementById("dashboard-main");
  const sidebarButtons = document.querySelectorAll(".sidebar-btn");

  if (mainContainer) {
    function loadPage(page) {
      fetch(`pages/${page}`)
        .then((res) => (res.ok ? res.text() : Promise.reject("❌ Load failed")))
        .then((html) => {
          mainContainer.innerHTML = html;
          if (page === "post-task.html") attachPostTaskEvents();
          if (page === "task-feed.html") loadTaskFeed();
        })
        .catch((err) => {
          mainContainer.innerHTML = `<p style="padding: 2rem; color: red;">${err}</p>`;
        });
    }

    sidebarButtons.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        const page = btn.getAttribute("data-page");
        sidebarButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        loadPage(page);
      });
    });

    loadPage("dashboard-content.html");
  }
});

// ========== POST TASK ==========
function attachPostTaskEvents() {
  const postTaskBtn = document.getElementById("post-task-btn");
  if (!postTaskBtn) return;

  postTaskBtn.addEventListener("click", async () => {
    const user_id = localStorage.getItem("user_id");
    if (!user_id) return alert("User not logged in.");

    const taskTitle = document.getElementById("task-title").value.trim();
    const taskDescription = document.getElementById("task-desc").value.trim();
    const taskTime = document.getElementById("task-time").value;
    const taskLocation = document.querySelector("input[name='location-type']")?.value.trim();
    const taskTagsinput = document.getElementById("task-tags").value.trim();

    // Input validation (use existing validation functions)
    const taskTags = taskTagsinput.split(',').map(tag => tag.trim()).filter(Boolean);
    if (taskTags.length === 0) {
      return alert("❌ You must select at least one tag.");
    }

    // Construct the task object to send to the backend
    const task = {
      title: taskTitle,
      tags: taskTags, // Including the category in the tags array
      description: taskDescription,
      deadline: taskTime,
      location: taskLocation
    };

    console.log("Posting task:", task);

    try {
      const res = await fetch("http://localhost:8000/tasks/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": user_id,
        },
        body: JSON.stringify(task),
      });

      if (!res.ok) throw new Error("Post failed");
      const result = await res.json();
      alert("🎉 Task posted!");
      console.log(result);
    } catch (err) {
      console.error(err);
      alert("❌ Posting failed.");
    }
  });
}

// ========== LOAD TASK FEED ==========
async function loadTaskFeed() {
const list = document.getElementById("task-feed-list") || document.getElementById("task-feed-cards");
const showing = document.querySelector(".showing-tasks");
const user_id = localStorage.getItem("user_id");

if (!list || !showing || !user_id) {
console.error("🚫 Missing one or more required elements or user ID.");
return;
}

console.log("📡 Fetching tasks from backend...");

try {
const res = await fetch("http://localhost:8000/tasks/open?limit=100", {
headers: { "x-user-id": user_id },
});

if (!res.ok) throw new Error(`❌ Task fetch failed with status ${res.status}`);

const data = await res.json();
console.log("📦 Raw response from backend:", data);

if (!Array.isArray(data.tasks)) {
throw new Error("🚫 `tasks` is not an array in the response.");
}

const tasks = data.tasks;
console.log(`✅ Successfully fetched ${tasks.length} tasks.`);
showing.textContent = `Showing ${tasks.length} of ${tasks.length} tasks`;
list.innerHTML = "";

for (const task of tasks) {
console.log(`👤 Fetching poster info for user: ${task.posted_by}`);
let fullName = "Anonymous";

try {
const userRes = await fetch(`http://127.0.0.1:8000/users/${task.posted_by}`);
if (!userRes.ok) throw new Error(`❌ User fetch failed with status ${userRes.status}`);
const user = await userRes.json();
fullName = user.full_name || fullName;
console.log(`✅ Poster full name: ${fullName}`);
} catch (userErr) {
console.error("⚠️ Failed to fetch poster info:", userErr);
}

const card = `
<div class="task-card">
<div class="task-left">
<h3>${task.title}</h3>
<div class="task-tags">${task.description}</div>
<div class="task-meta">
<span class="task-points">${task.points} pts</span>
<span class="task-due">Due in ${task.time}</span>
</div>
<p class="task-desc">${task.tags.map((tag) => `<span>${tag}</span>`).join("")}</p>
<div class="task-details">
<span>${task.location}</span>
</div>
</div>
<div class="task-right">
<div class="task-buttons">
<button class="btn-blue view-details-btn" data-task='${JSON.stringify(task)}' data-poster='${fullName}'>View Details</button>
<button class="btn-outline">Contact Details</button>
</div>
</div>
</div>
`;

list.insertAdjacentHTML("beforeend", card);
}

console.log("🎨 Task cards rendered. Setting up 'View Details' listeners...");

document.querySelectorAll(".view-details-btn").forEach((btn) => {
btn.addEventListener("click", () => {
console.log("👀 View Details clicked.");
const task = JSON.parse(btn.dataset.task);
const poster = btn.dataset.poster;

const popup = document.getElementById("popup-modal");
const contentBox = popup.querySelector(".popup-content");

const tagsHTML = task.tags.map(tag => `<span class="tag">${tag}</span>`).join("");
const applicants = task.applicants?.length || 0;
const attachments = task.attachments?.length || 0;

contentBox.innerHTML = `
<h2>${task.title}</h2>
<div class="tags">${tagsHTML}</div>
<p><strong>Description:</strong> ${task.description}</p>
<p><strong>Location:</strong> ${task.location}</p>
<p><strong>Deadline:</strong> ${task.time}</p>
<p><strong>Posted By:</strong> ${poster}</p>
<p><strong>Applicants:</strong> ${applicants}</p>
<div class="popup-actions">
<button class="btn-blue">Accept Task</button>
<button class="btn-outline close-popup">x</button>
</div>
`;

document.querySelectorAll(".close-popup").forEach((closeBtn) => {
closeBtn.addEventListener("click", () => {
popup.classList.add("hidden");
contentBox.innerHTML = "";
console.log("❌ Popup closed.");
});
});

const acceptBtn = contentBox.querySelector(".btn-blue");
acceptBtn.addEventListener("click", async () => {
const user_id = localStorage.getItem("user_id");
if (!user_id) {
alert("User not logged in!");
console.error("🚫 No user_id in localStorage");
return;
}

console.log(`📨 Applying for task ID: ${task.id}...`);

try {
const res = await fetch(`http://127.0.0.1:8000/tasks/apply/${task.id}`, {
method: "POST",
headers: {
"Content-Type": "application/json",
"x-user-id": user_id,
},
});

if (!res.ok) throw new Error(`❌ Application failed with status ${res.status}`);
alert("🎉 Successfully applied for the task!");
popup.classList.add("hidden");
console.log("✅ Task application successful.");
} catch (err) {
console.error("❌ Failed to apply for task:", err);
alert("❌ Failed to apply. Try again.");
}
});

popup.classList.remove("hidden");
console.log("📦 Popup opened with task details.");
});
});

} catch (err) {
console.error("🔥 Error loading tasks:", err);
list.innerHTML = `<p style="color:red">⚠️ Failed to load tasks.</p>`;
}
}

// 👇 Close modal on DOM ready
document.addEventListener("DOMContentLoaded", () => {
const popup = document.getElementById("popup-modal");
document.addEventListener("click", (e) => {
if (e.target.classList.contains("close-popup")) {
popup.classList.add("hidden");
popup.querySelector(".popup-content").innerHTML = "";
console.log("❌ Popup closed (global listener).");
}
});
});
