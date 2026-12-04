/* =========================================================
   app.js  -  The main controller.
   - Shows login, then the app for the logged-in role
   - Builds the menu for each role
   - Renders every page: dashboard, admissions (students),
     classes, attendance, fees & challans, exams, results, reports
   Every data page has Add / Edit / Delete / Search.
   ========================================================= */

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => 'PKR ' + Number(n || 0).toLocaleString();

// ----- Role-based menus: each role only sees its own screens -----
const MENUS = {
  admin: [
    ['dashboard', 'Dashboard'], ['admissions', 'Admissions'], ['classes', 'Classes'],
    ['attendance', 'Attendance'], ['fees', 'Fees & Challans'], ['exams', 'Exams'],
    ['results', 'Results'], ['reports', 'Reports']
  ],
  teacher: [
    ['dashboard', 'Dashboard'], ['attendance', 'Attendance'], ['exams', 'Exams'],
    ['results', 'Results'], ['reports', 'Reports']
  ],
  student: [
    ['dashboard', 'My Dashboard'], ['attendance', 'My Attendance'],
    ['fees', 'My Fees'], ['results', 'My Result Card']
  ],
  parent: [
    ['dashboard', 'Child Dashboard'], ['attendance', 'Child Attendance'],
    ['fees', 'Child Fees'], ['results', 'Child Result Card']
  ]
};

let USER = null;        // logged-in user
let PAGE = 'dashboard'; // current page key

// ================= BOOT =================
document.addEventListener('DOMContentLoaded', async () => {
  await DB.seed();
  bindGlobal();
  USER = Auth.current();
  USER ? showApp() : showLogin();
});

function bindGlobal() {
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await Auth.login($('#login-username').value, $('#login-password').value);
    if (!res.ok) { $('#login-error').textContent = res.msg; return; }
    USER = res.user;
    $('#login-error').textContent = '';
    $('#login-password').value = '';
    showApp();
  });
  $('#logout-btn').addEventListener('click', () => { Auth.logout(); USER = null; showLogin(); });
  $('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
}

function showLogin() {
  document.body.classList.remove('logged-in');
  $('#app-view').classList.add('hidden');
  $('#login-view').classList.remove('hidden');
}

function showApp() {
  document.body.classList.add('logged-in');
  $('#login-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  $('#user-label').textContent = `${USER.name} (${USER.role})`;
  buildNav();
  go(MENUS[USER.role][0][0]);
}

function buildNav() {
  $('#nav').innerHTML = MENUS[USER.role].map(([key, label]) =>
    `<a class="nav-item" data-page="${key}">${label}</a>`).join('');
  $('#nav').querySelectorAll('.nav-item').forEach(a =>
    a.addEventListener('click', () => { go(a.dataset.page); $('#sidebar').classList.remove('open'); }));
}

// Route to a page (only if this role is allowed to see it)
function go(page) {
  if (!MENUS[USER.role].some(([k]) => k === page)) page = MENUS[USER.role][0][0];
  PAGE = page;
  document.querySelectorAll('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  const label = MENUS[USER.role].find(([k]) => k === page)[1];
  $('#page-title').textContent = label;
  const renderers = {
    dashboard: renderDashboard, admissions: renderStudents, classes: renderClasses,
    attendance: renderAttendance, fees: renderFees, exams: renderExams,
    results: renderResults, reports: renderReports
  };
  renderers[page]();
  window.scrollTo(0, 0);
}

// Students visible to the current user (role based)
function visibleStudents() {
  const all = DB.all('students');
  if (USER.role === 'student' || USER.role === 'parent') {
    return all.filter(s => s.id === USER.studentId);
  }
  return all;
}
const className = (id) => { const c = DB.find('classes', id); return c ? `${c.name}-${c.section}` : '-'; };
const studentName = (id) => { const s = DB.find('students', id); return s ? s.name : '-'; };

// Shared table + search helper. Returns the matching rows for a query.
function matches(q, fields) {
  q = (q || '').trim().toLowerCase();
  return (r) => !q || fields.some(f => String(f(r) ?? '').toLowerCase().includes(q));
}

// Modal form (used for Add and Edit)
function openModal(title, bodyHtml, onSave) {
  closeModal();
  const wrap = document.createElement('div');
  wrap.id = 'modal';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px';
  wrap.innerHTML = `
    <div class="card" style="width:100%;max-width:640px;max-height:90vh;overflow:auto;margin:0">
      <div class="toolbar"><h2 style="margin:0">${esc(title)}</h2>
        <button class="btn btn-small" id="modal-close">✕</button></div>
      <form id="modal-form">${bodyHtml}
        <p class="error" id="modal-error"></p>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Save</button>
          <button type="button" class="btn" id="modal-cancel">Cancel</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(wrap);
  $('#modal-close').onclick = $('#modal-cancel').onclick = closeModal;
  $('#modal-form').onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    const err = onSave(data);
    if (err) { $('#modal-error').textContent = err; return; }
    closeModal();
  };
}
function closeModal() { const m = $('#modal'); if (m) m.remove(); }

// Confirm before delete
function confirmDelete(text, fn) {
  if (confirm(text)) { fn(); go(PAGE); }
}

// Build a <select> option list
function opts(list, valueKey, labelFn, selected) {
  return list.map(x => `<option value="${x[valueKey]}" ${String(x[valueKey]) === String(selected) ? 'selected' : ''}>${esc(labelFn(x))}</option>`).join('');
}

// ================= DASHBOARD =================
function renderDashboard() {
  const isStaff = USER.role === 'admin' || USER.role === 'teacher';
  const students = visibleStudents();
  const att = DB.all('attendance').filter(a => students.some(s => s.id === a.studentId));
  const fees = DB.all('fees').filter(f => students.some(s => s.id === f.studentId));
  const feeTot = DB.feeSummary(fees);
  const attPct = DB.attendancePercent(att);

  if (isStaff) {
    const results = DB.all('results');
    const passCount = students.filter(s => {
      const rs = results.filter(r => r.studentId === s.id);
      return rs.length && DB.resultSummary(rs.map(r => ({ ...r, ...DB.find('exams', r.examId) }))).status === 'Pass';
    }).length;
    $('#content').innerHTML = `
      <div class="grid">
        <div class="card stat"><div class="num">${DB.all('students').length}</div><div class="label">Total Students</div></div>
        <div class="card stat green"><div class="num">${DB.all('classes').length}</div><div class="label">Classes</div></div>
        <div class="card stat amber"><div class="num">${money(feeTot.total)}</div><div class="label">Total Fees Billed</div></div>
        <div class="card stat red"><div class="num">${money(feeTot.due)}</div><div class="label">Fees Due</div></div>
        <div class="card stat green"><div class="num">${money(feeTot.paid)}</div><div class="label">Fees Collected</div></div>
        <div class="card stat"><div class="num">${attPct}%</div><div class="label">Overall Attendance</div></div>
        <div class="card stat"><div class="num">${passCount}</div><div class="label">Students Passing</div></div>
        <div class="card stat"><div class="num">${DB.all('exams').length}</div><div class="label">Exams Scheduled</div></div>
      </div>
      <div class="card"><h3>Quick actions</h3>
        <div class="form-actions">
          ${MENUS[USER.role].filter(([k]) => k !== 'dashboard').map(([k, l]) =>
            `<button class="btn btn-primary" onclick="go('${k}')">${l}</button>`).join('')}
        </div></div>`;
  } else {
    const s = students[0];
    const res = DB.all('results').filter(r => r.studentId === s.id);
    const exams = res.map(r => ({ ...r, ...DB.find('exams', r.examId) }));
    const rs = DB.resultSummary(exams);
    $('#content').innerHTML = `
      <div class="card"><h2>Welcome, ${esc(s.name)}</h2>
        <p class="muted">Class ${esc(className(s.classId))} · Roll No ${esc(s.rollNo)}</p></div>
      <div class="grid">
        <div class="card stat green"><div class="num">${attPct}%</div><div class="label">Attendance</div></div>
        <div class="card stat red"><div class="num">${money(feeTot.due)}</div><div class="label">Fees Due</div></div>
        <div class="card stat"><div class="num">${rs.pct}%</div><div class="label">Exam Percentage</div></div>
        <div class="card stat amber"><div class="num">${rs.grade || '-'}</div><div class="label">Grade</div></div>
      </div>`;
  }
}

// ================= ADMISSIONS (students) =================
function renderStudents() {
  $('#content').innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="search"><input id="q" placeholder="Search name, roll no, parent, phone..."/></div>
        <button class="btn btn-primary" id="add">+ Add Student</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Roll</th><th>Name</th><th>Class</th><th>Parent</th><th>Phone</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="rows"></tbody></table></div>
    </div>`;
  const draw = () => {
    const f = matches($('#q').value, [r => r.rollNo, r => r.name, r => r.parentName, r => r.phone, r => className(r.classId)]);
    const rows = DB.all('students').filter(f);
    $('#rows').innerHTML = rows.length ? rows.map(s => `
      <tr><td>${esc(s.rollNo)}</td><td>${esc(s.name)}</td><td>${esc(className(s.classId))}</td>
      <td>${esc(s.parentName)}</td><td>${esc(s.phone)}</td>
      <td><span class="badge ${s.status === 'Active' ? 'green' : 'red'}">${esc(s.status)}</span></td>
      <td class="actions">
        <button class="btn btn-small btn-warn" onclick="editStudent(${s.id})">Edit</button>
        <button class="btn btn-small btn-danger" onclick="deleteStudent(${s.id})">Delete</button>
      </td></tr>`).join('') : `<tr><td colspan="7" class="empty">No students found</td></tr>`;
  };
  $('#q').oninput = draw; $('#add').onclick = () => studentForm(); draw();
}
function studentForm(s = {}) {
  const isEdit = !!s.id;
  openModal(isEdit ? 'Edit Student' : 'New Admission', `
    <div class="form-grid">
      <label>Roll No<input name="rollNo" required value="${esc(s.rollNo)}"/></label>
      <label>Full Name<input name="name" required value="${esc(s.name)}"/></label>
      <label>Gender<select name="gender">${['Male', 'Female'].map(g => `<option ${s.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label>Date of Birth<input type="date" name="dob" value="${esc(s.dob)}"/></label>
      <label>Class<select name="classId">${opts(DB.all('classes'), 'id', c => `${c.name}-${c.section}`, s.classId)}</select></label>
      <label>Parent Name<input name="parentName" value="${esc(s.parentName)}"/></label>
      <label>Phone<input name="phone" value="${esc(s.phone)}"/></label>
      <label>Address<input name="address" value="${esc(s.address)}"/></label>
      <label>Admission Date<input type="date" name="admissionDate" value="${esc(s.admissionDate)}"/></label>
      <label>Status<select name="status">${['Active', 'Inactive'].map(g => `<option ${s.status === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </div>`, (d) => {
    if (!d.rollNo || !d.name) return 'Roll number and name are required';
    const dup = DB.all('students').find(x => x.rollNo === d.rollNo.trim() && x.id !== s.id);
    if (dup) return 'That roll number already exists';
    d.classId = Number(d.classId);
    isEdit ? DB.update('students', s.id, d) : DB.insert('students', d);
    go('admissions');
  });
}
function editStudent(id) { studentForm(DB.find('students', id)); }
function deleteStudent(id) {
  confirmDelete('Delete this student and all their attendance, fees and results?', () => {
    ['attendance', 'fees', 'results'].forEach(t => DB.all(t).filter(r => r.studentId === id).forEach(r => DB.remove(t, r.id)));
    DB.remove('students', id);
  });
}

// ================= CLASSES =================
function renderClasses() {
  $('#content').innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="search"><input id="q" placeholder="Search class, section or teacher..."/></div>
        <button class="btn btn-primary" id="add">+ Add Class</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Class</th><th>Section</th><th>Class Teacher</th><th>Capacity</th><th>Students</th><th>Actions</th></tr></thead>
        <tbody id="rows"></tbody></table></div>
    </div>`;
  const draw = () => {
    const f = matches($('#q').value, [r => r.name, r => r.section, r => r.teacher]);
    const rows = DB.all('classes').filter(f);
    $('#rows').innerHTML = rows.length ? rows.map(c => `
      <tr><td>${esc(c.name)}</td><td>${esc(c.section)}</td><td>${esc(c.teacher)}</td><td>${c.capacity}</td>
      <td>${DB.all('students').filter(s => s.classId === c.id).length}</td>
      <td class="actions">
        <button class="btn btn-small btn-warn" onclick="classForm(${c.id})">Edit</button>
        <button class="btn btn-small btn-danger" onclick="deleteClass(${c.id})">Delete</button>
      </td></tr>`).join('') : `<tr><td colspan="6" class="empty">No classes found</td></tr>`;
  };
  $('#q').oninput = draw; $('#add').onclick = () => classForm(); draw();
}
function classForm(id) {
  const c = id ? DB.find('classes', id) : {};
  openModal(id ? 'Edit Class' : 'Add Class', `
    <div class="form-grid">
      <label>Class Name<input name="name" required value="${esc(c.name)}"/></label>
      <label>Section<input name="section" required value="${esc(c.section)}"/></label>
      <label>Class Teacher<input name="teacher" value="${esc(c.teacher)}"/></label>
      <label>Capacity<input type="number" name="capacity" min="1" value="${c.capacity || 30}"/></label>
    </div>`, (d) => {
    if (!d.name || !d.section) return 'Name and section are required';
    d.capacity = Number(d.capacity);
    id ? DB.update('classes', id, d) : DB.insert('classes', d);
    go('classes');
  });
}
function deleteClass(id) {
  if (DB.all('students').some(s => s.classId === id)) { alert('Move or remove the students of this class first.'); return; }
  confirmDelete('Delete this class?', () => DB.remove('classes', id));
}

// ================= ATTENDANCE =================
function renderAttendance() {
  const canEdit = USER.role === 'admin' || USER.role === 'teacher';
  const students = visibleStudents();
  const att = DB.all('attendance').filter(a => students.some(s => s.id === a.studentId));
  const pctRows = students.map(s => {
    const rows = att.filter(a => a.studentId === s.id);
    return { s, days: rows.length, pct: DB.attendancePercent(rows) };
  });
  $('#content').innerHTML = `
    <div class="card">
      <h3>Attendance %</h3>
      <div class="table-wrap"><table>
        <thead><tr><th>Roll</th><th>Student</th><th>Class</th><th>Days Marked</th><th>Attendance %</th></tr></thead>
        <tbody>${pctRows.map(r => `<tr><td>${esc(r.s.rollNo)}</td><td>${esc(r.s.name)}</td>
          <td>${esc(className(r.s.classId))}</td><td>${r.days}</td>
          <td><span class="badge ${r.pct >= 75 ? 'green' : 'red'}">${r.pct}%</span></td></tr>`).join('')}</tbody>
      </table></div>
      <p class="muted">Present and Late count as attended. Absent and Leave do not. Attendance % = attended days ÷ marked days × 100.</p>
    </div>
    ${canEdit ? `
    <div class="card">
      <div class="toolbar">
        <div class="search"><input id="q" placeholder="Search attendance by student or date..."/></div>
        <button class="btn btn-primary" id="add">+ Mark Attendance</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Student</th><th>Class</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="rows"></tbody></table></div>
    </div>` : ''}`;
  if (!canEdit) return;
  const draw = () => {
    const f = matches($('#q').value, [r => r.date, r => studentName(r.studentId), r => r.status]);
    const rows = DB.all('attendance').filter(f).sort((a, b) => b.date.localeCompare(a.date));
    $('#rows').innerHTML = rows.length ? rows.map(a => `
      <tr><td>${esc(a.date)}</td><td>${esc(studentName(a.studentId))}</td><td>${esc(className(a.classId))}</td>
      <td><span class="badge ${a.status === 'Present' ? 'green' : a.status === 'Absent' ? 'red' : 'amber'}">${esc(a.status)}</span></td>
      <td class="actions">
        <button class="btn btn-small btn-warn" onclick="attendanceForm(${a.id})">Edit</button>
        <button class="btn btn-small btn-danger" onclick="deleteAttendance(${a.id})">Delete</button>
      </td></tr>`).join('') : `<tr><td colspan="5" class="empty">No records found</td></tr>`;
  };
  $('#q').oninput = draw; $('#add').onclick = () => attendanceForm(); draw();
}
function attendanceForm(id) {
  const a = id ? DB.find('attendance', id) : { date: new Date().toISOString().slice(0, 10), status: 'Present' };
  openModal(id ? 'Edit Attendance' : 'Mark Attendance', `
    <div class="form-grid">
      <label>Student<select name="studentId">${opts(DB.all('students'), 'id', s => `${s.rollNo} - ${s.name}`, a.studentId)}</select></label>
      <label>Date<input type="date" name="date" required value="${esc(a.date)}"/></label>
      <label>Status<select name="status">${['Present', 'Late', 'Absent', 'Leave'].map(x => `<option ${a.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    </div>`, (d) => {
    const student = DB.find('students', d.studentId);
    if (!student) return 'Choose a student';
    const exists = DB.all('attendance').find(x => x.studentId === Number(d.studentId) && x.date === d.date && x.id !== (id || -1));
    if (exists) return 'Attendance for this student on this date already exists';
    d.studentId = Number(d.studentId); d.classId = student.classId;
    id ? DB.update('attendance', id, d) : DB.insert('attendance', d);
    go('attendance');
  });
}
function deleteAttendance(id) { confirmDelete('Delete this attendance record?', () => DB.remove('attendance', id)); }

// ================= FEES & CHALLANS =================
function renderFees() {
  const canEdit = USER.role === 'admin';
  const students = visibleStudents();
  const fees = DB.all('fees').filter(f => students.some(s => s.id === f.studentId));
  const sum = DB.feeSummary(fees);
  $('#content').innerHTML = `
    <div class="grid">
      <div class="card stat"><div class="num">${money(sum.total)}</div><div class="label">Total Billed</div></div>
      <div class="card stat green"><div class="num">${money(sum.paid)}</div><div class="label">Total Paid</div></div>
      <div class="card stat red"><div class="num">${money(sum.due)}</div><div class="label">Total Due</div></div>
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="search"><input id="q" placeholder="Search student, fee title, month, status..."/></div>
        ${canEdit ? '<button class="btn btn-primary" id="add">+ Add Fee</button>' : ''}
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Student</th><th>Fee</th><th>Month</th><th>Amount</th><th>Paid</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="rows"></tbody></table></div>
    </div>`;
  const draw = () => {
    const f = matches($('#q').value, [r => studentName(r.studentId), r => r.title, r => r.month, r => feeStatus(r)]);
    const rows = fees.filter(f);
    $('#rows').innerHTML = rows.length ? rows.map(x => {
      const due = Number(x.amount) - Number(x.paid);
      const st = feeStatus(x);
      return `<tr><td>${esc(studentName(x.studentId))}</td><td>${esc(x.title)}</td><td>${esc(x.month)}</td>
        <td>${money(x.amount)}</td><td>${money(x.paid)}</td><td>${money(due)}</td>
        <td><span class="badge ${st === 'Paid' ? 'green' : st === 'Partial' ? 'amber' : 'red'}">${st}</span></td>
        <td class="actions">
          <button class="btn btn-small btn-primary" onclick="challan(${x.id})">Challan</button>
          ${canEdit ? `<button class="btn btn-small btn-warn" onclick="feeForm(${x.id})">Edit</button>
          <button class="btn btn-small btn-danger" onclick="deleteFee(${x.id})">Delete</button>` : ''}
        </td></tr>`;
    }).join('') : `<tr><td colspan="8" class="empty">No fees found</td></tr>`;
  };
  $('#q').oninput = draw;
  if (canEdit) $('#add').onclick = () => feeForm();
  draw();
}
function feeStatus(f) {
  if (Number(f.paid) >= Number(f.amount)) return 'Paid';
  if (Number(f.paid) > 0) return 'Partial';
  return 'Unpaid';
}
function feeForm(id) {
  const f = id ? DB.find('fees', id) : { month: 'April', paid: 0 };
  openModal(id ? 'Edit Fee' : 'Add Fee', `
    <div class="form-grid">
      <label>Student<select name="studentId">${opts(DB.all('students'), 'id', s => `${s.rollNo} - ${s.name}`, f.studentId)}</select></label>
      <label>Fee Title<input name="title" required value="${esc(f.title || 'Tuition Fee')}"/></label>
      <label>Month<input name="month" value="${esc(f.month)}"/></label>
      <label>Amount (PKR)<input type="number" name="amount" min="0" required value="${f.amount ?? ''}"/></label>
      <label>Paid (PKR)<input type="number" name="paid" min="0" value="${f.paid ?? 0}"/></label>
      <label>Due Date<input type="date" name="dueDate" value="${esc(f.dueDate)}"/></label>
    </div>`, (d) => {
    d.studentId = Number(d.studentId);
    d.amount = Number(d.amount); d.paid = Number(d.paid || 0);
    if (d.amount < 0 || d.paid < 0) return 'Amounts cannot be negative';
    if (d.paid > d.amount) return 'Paid cannot be more than the amount';
    id ? DB.update('fees', id, d) : DB.insert('fees', d);
    go('fees');
  });
}
function deleteFee(id) { confirmDelete('Delete this fee record?', () => DB.remove('fees', id)); }

// Printable challan (fee voucher)
function challan(id) {
  const f = DB.find('fees', id);
  const s = DB.find('students', f.studentId);
  const due = Number(f.amount) - Number(f.paid);
  openModal('Fee Challan', `
    <div class="challan">
      <h3>CodeFaiz School - Fee Challan</h3>
      <p><strong>Student:</strong> ${esc(s.name)} &nbsp; <strong>Roll:</strong> ${esc(s.rollNo)}</p>
      <p><strong>Class:</strong> ${esc(className(s.classId))} &nbsp; <strong>Month:</strong> ${esc(f.month)}</p>
      <table>
        <tr><th>Description</th><th>Amount</th></tr>
        <tr><td>${esc(f.title)}</td><td>${money(f.amount)}</td></tr>
        <tr><td>Paid so far</td><td>${money(f.paid)}</td></tr>
        <tr><th>Amount Payable</th><th>${money(due)}</th></tr>
      </table>
      <p><strong>Due date:</strong> ${esc(f.dueDate)}</p>
    </div>
    <div class="form-actions no-print">
      <button type="button" class="btn btn-primary" onclick="window.print()">Print Challan</button>
    </div>`, () => {});
  // The save button is not needed for challan, hide it
  const save = document.querySelector('#modal-form button[type=submit]');
  if (save) save.remove();
}

// ================= EXAMS =================
function renderExams() {
  const canEdit = USER.role === 'admin' || USER.role === 'teacher';
  const ex = DB.all('exams');
  $('#content').innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="search"><input id="q" placeholder="Search exam, subject or class..."/></div>
        ${canEdit ? '<button class="btn btn-primary" id="add">+ Add Exam</button>' : ''}
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Exam</th><th>Class</th><th>Subject</th><th>Date</th><th>Max</th><th>Pass</th><th>Actions</th></tr></thead>
        <tbody id="rows"></tbody></table></div>
    </div>`;
  const draw = () => {
    const f = matches($('#q').value, [r => r.name, r => r.subject, r => className(r.classId)]);
    const rows = ex.filter(f);
    $('#rows').innerHTML = rows.length ? rows.map(e => `
      <tr><td>${esc(e.name)}</td><td>${esc(className(e.classId))}</td><td>${esc(e.subject)}</td>
      <td>${esc(e.date)}</td><td>${e.maxMarks}</td><td>${e.passMarks}</td>
      <td class="actions">${canEdit ? `
        <button class="btn btn-small btn-warn" onclick="examForm(${e.id})">Edit</button>
        <button class="btn btn-small btn-danger" onclick="deleteExam(${e.id})">Delete</button>` : '-'}
      </td></tr>`).join('') : `<tr><td colspan="7" class="empty">No exams found</td></tr>`;
  };
  $('#q').oninput = draw;
  if (canEdit) $('#add').onclick = () => examForm();
  draw();
}
function examForm(id) {
  const e = id ? DB.find('exams', id) : { maxMarks: 100, passMarks: 40, date: new Date().toISOString().slice(0, 10) };
  openModal(id ? 'Edit Exam' : 'Add Exam', `
    <div class="form-grid">
      <label>Exam Name<input name="name" required value="${esc(e.name)}"/></label>
      <label>Class<select name="classId">${opts(DB.all('classes'), 'id', c => `${c.name}-${c.section}`, e.classId)}</select></label>
      <label>Subject<input name="subject" required value="${esc(e.subject)}"/></label>
      <label>Date<input type="date" name="date" value="${esc(e.date)}"/></label>
      <label>Max Marks<input type="number" name="maxMarks" min="1" required value="${e.maxMarks}"/></label>
      <label>Pass Marks<input type="number" name="passMarks" min="0" required value="${e.passMarks}"/></label>
    </div>`, (d) => {
    d.classId = Number(d.classId); d.maxMarks = Number(d.maxMarks); d.passMarks = Number(d.passMarks);
    if (d.passMarks > d.maxMarks) return 'Pass marks cannot be more than max marks';
    id ? DB.update('exams', id, d) : DB.insert('exams', d);
    go('exams');
  });
}
function deleteExam(id) {
  confirmDelete('Delete this exam and all its marks?', () => {
    DB.all('results').filter(r => r.examId === id).forEach(r => DB.remove('results', r.id));
    DB.remove('exams', id);
  });
}

// ================= RESULTS (marks entry + result cards) =================
function renderResults() {
  const canEdit = USER.role === 'admin' || USER.role === 'teacher';
  const students = visibleStudents();

  // Staff: marks entry table. Students/parents: their result card.
  let html = '';
  if (canEdit) {
    html += `<div class="card">
      <div class="toolbar">
        <div class="search"><input id="q" placeholder="Search student, exam or subject..."/></div>
        <button class="btn btn-primary" id="add">+ Enter Marks</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Student</th><th>Exam</th><th>Subject</th><th>Marks</th><th>Max</th><th>Actions</th></tr></thead>
        <tbody id="rows"></tbody></table></div></div>`;
  }
  html += `<div class="card"><h3>Result Cards</h3><div id="cards"></div></div>`;
  $('#content').innerHTML = html;

  if (canEdit) {
    const draw = () => {
      const q = $('#q').value;
      const rows = DB.all('results').map(r => ({ ...r, exam: DB.find('exams', r.examId) }))
        .filter(matches(q, [r => studentName(r.studentId), r => r.exam && r.exam.name, r => r.exam && r.exam.subject]));
      $('#rows').innerHTML = rows.length ? rows.map(r => `
        <tr><td>${esc(studentName(r.studentId))}</td><td>${esc(r.exam ? r.exam.name : '-')}</td>
        <td>${esc(r.exam ? r.exam.subject : '-')}</td>
        <td>${r.marks} ${Number(r.marks) < r.exam.passMarks ? '<span class="badge red">Fail</span>' : ''}</td>
        <td>${r.exam ? r.exam.maxMarks : '-'}</td>
        <td class="actions">
          <button class="btn btn-small btn-warn" onclick="markForm(${r.id})">Edit</button>
          <button class="btn btn-small btn-danger" onclick="deleteMark(${r.id})">Delete</button>
        </td></tr>`).join('') : `<tr><td colspan="6" class="empty">No marks found</td></tr>`;
    };
    $('#q').oninput = draw; $('#add').onclick = () => markForm(); draw();
  }
  drawResultCards(students);
}

function drawResultCards(students) {
  const box = $('#cards');
  if (!students.length) { box.innerHTML = '<p class="empty">No students</p>'; return; }
  box.innerHTML = students.map(s => {
    const marks = DB.all('results').filter(r => r.studentId === s.id)
      .map(r => ({ ...r, ...DB.find('exams', r.examId) }));
    const sum = DB.resultSummary(marks);
    return `<div class="card" style="box-shadow:none;border:1px solid var(--border)" id="card-${s.id}">
      <div class="report-head">
        <h3>CodeFaiz School - Result Card</h3>
        <p><strong>${esc(s.name)}</strong> · Roll ${esc(s.rollNo)} · Class ${esc(className(s.classId))}</p>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Subject</th><th>Exam</th><th>Marks</th><th>Max</th><th>Pass</th><th>Result</th></tr></thead>
        <tbody>${marks.length ? marks.map(m => `<tr><td>${esc(m.subject)}</td><td>${esc(m.name)}</td>
          <td>${m.marks}</td><td>${m.maxMarks}</td><td>${m.passMarks}</td>
          <td><span class="badge ${Number(m.marks) >= m.passMarks ? 'green' : 'red'}">${Number(m.marks) >= m.passMarks ? 'Pass' : 'Fail'}</span></td></tr>`).join('')
          : `<tr><td colspan="6" class="empty">No marks yet</td></tr>`}</tbody>
      </table></div>
      <p><strong>Total:</strong> ${sum.obtained} / ${sum.max} &nbsp;
         <strong>Percentage:</strong> ${sum.pct}% &nbsp; <strong>Grade:</strong> ${sum.grade || '-'} &nbsp;
         <strong>Status:</strong> ${marks.length ? sum.status : '-'}</p>
      <div class="form-actions no-print"><button class="btn btn-primary btn-small" onclick="printCard(${s.id})">Print Result Card</button></div>
    </div>`;
  }).join('');
}

function markForm(id) {
  const m = id ? DB.find('results', id) : {};
  openModal(id ? 'Edit Marks' : 'Enter Marks', `
    <div class="form-grid">
      <label>Student<select name="studentId">${opts(DB.all('students'), 'id', s => `${s.rollNo} - ${s.name}`, m.studentId)}</select></label>
      <label>Exam (subject)<select name="examId">${opts(DB.all('exams'), 'id', e => `${e.name} - ${e.subject}`, m.examId)}</select></label>
      <label>Marks Obtained<input type="number" name="marks" min="0" required value="${m.marks ?? ''}"/></label>
    </div>`, (d) => {
    d.studentId = Number(d.studentId); d.examId = Number(d.examId); d.marks = Number(d.marks);
    const exam = DB.find('exams', d.examId);
    if (!exam) return 'Choose an exam';
    if (d.marks < 0 || d.marks > exam.maxMarks) return `Marks must be between 0 and ${exam.maxMarks}`;
    const dup = DB.all('results').find(r => r.studentId === d.studentId && r.examId === d.examId && r.id !== (id || -1));
    if (dup) return 'Marks for this student and exam already exist';
    id ? DB.update('results', id, d) : DB.insert('results', d);
    go('results');
  });
}
function deleteMark(id) { confirmDelete('Delete these marks?', () => DB.remove('results', id)); }

function printCard(id) {
  const card = document.getElementById('card-' + id);
  if (!card) return;
  const w = window.open('', '_blank');
  w.document.write(`<html><head><title>Result Card</title><link rel="stylesheet" href="css/style.css"></head><body style="padding:20px">${card.innerHTML.replace(/<div class="form-actions no-print">[\s\S]*?<\/div>/, '')}</body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 300);
}

// ================= REPORTS (printable) =================
function renderReports() {
  const students = DB.all('students');
  const classes = DB.all('classes');
  $('#content').innerHTML = `
    <div class="card no-print">
      <h3>Printable Reports</h3>
      <div class="form-grid">
        <label>Report type<select id="rtype">
          <option value="students">Student list</option>
          <option value="attendance">Attendance summary</option>
          <option value="fees">Fee summary</option>
          <option value="results">Class results</option>
        </select></label>
        <label>Class (optional)<select id="rclass"><option value="">All classes</option>${opts(classes, 'id', c => `${c.name}-${c.section}`, '')}</select></label>
      </div>
      <div class="form-actions"><button class="btn btn-primary" id="gen">Generate</button>
        <button class="btn" onclick="window.print()">Print</button></div>
    </div>
    <div class="card" id="report-area"></div>`;
  $('#gen').onclick = buildReport;
  buildReport();
}

function buildReport() {
  const type = $('#rtype').value;
  const classId = $('#rclass').value ? Number(document.getElementById('rclass').value) : null;
  const students = DB.all('students').filter(s => !classId || s.classId === classId);
  const today = new Date().toLocaleDateString();
  const head = `<div class="report-head"><h2>CodeFaiz School</h2><p><strong>${type.toUpperCase()} REPORT</strong></p>
    <small>Generated: ${today}${classId ? ' · Class ' + esc(className(classId)) : ''}</small></div>`;
  let body = '';

  if (type === 'students') {
    body = `<table><thead><tr><th>Roll</th><th>Name</th><th>Class</th><th>Parent</th><th>Phone</th><th>Status</th></tr></thead><tbody>
      ${students.map(s => `<tr><td>${esc(s.rollNo)}</td><td>${esc(s.name)}</td><td>${esc(className(s.classId))}</td>
      <td>${esc(s.parentName)}</td><td>${esc(s.phone)}</td><td>${esc(s.status)}</td></tr>`).join('')}
      </tbody></table><p><strong>Total students:</strong> ${students.length}</p>`;
  }
  if (type === 'attendance') {
    body = `<table><thead><tr><th>Roll</th><th>Name</th><th>Days Marked</th><th>Present/Late</th><th>Attendance %</th></tr></thead><tbody>
      ${students.map(s => {
        const rows = DB.all('attendance').filter(a => a.studentId === s.id);
        const att = rows.filter(a => a.status === 'Present' || a.status === 'Late').length;
        return `<tr><td>${esc(s.rollNo)}</td><td>${esc(s.name)}</td><td>${rows.length}</td><td>${att}</td><td>${DB.attendancePercent(rows)}%</td></tr>`;
      }).join('')}</tbody></table>`;
  }
  if (type === 'fees') {
    const fees = DB.all('fees').filter(f => students.some(s => s.id === f.studentId));
    const sum = DB.feeSummary(fees);
    body = `<table><thead><tr><th>Student</th><th>Fee</th><th>Amount</th><th>Paid</th><th>Due</th></tr></thead><tbody>
      ${fees.map(f => `<tr><td>${esc(studentName(f.studentId))}</td><td>${esc(f.title)}</td><td>${money(f.amount)}</td>
      <td>${money(f.paid)}</td><td>${money(f.amount - f.paid)}</td></tr>`).join('')}</tbody></table>
      <p><strong>Total billed:</strong> ${money(sum.total)} &nbsp; <strong>Total paid:</strong> ${money(sum.paid)} &nbsp; <strong>Total due:</strong> ${money(sum.due)}</p>`;
  }
  if (type === 'results') {
    body = `<table><thead><tr><th>Roll</th><th>Name</th><th>Total</th><th>Max</th><th>%</th><th>Grade</th><th>Status</th></tr></thead><tbody>
      ${students.map(s => {
        const marks = DB.all('results').filter(r => r.studentId === s.id).map(r => ({ ...r, ...DB.find('exams', r.examId) }));
        const sum = DB.resultSummary(marks);
        return `<tr><td>${esc(s.rollNo)}</td><td>${esc(s.name)}</td><td>${sum.obtained}</td><td>${sum.max}</td>
          <td>${sum.pct}%</td><td>${sum.grade || '-'}</td><td>${marks.length ? sum.status : '-'}</td></tr>`;
      }).join('')}</tbody></table>`;
  }
  $('#report-area').innerHTML = head + body;
}