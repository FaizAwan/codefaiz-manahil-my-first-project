/* =========================================================
   db.js  -  The "database" layer.
   All data lives in the browser's localStorage as JSON.
   Tables: users, students, classes, attendance, fees, exams, results
   ========================================================= */

const DB = (() => {
  const KEY = 'sms_db_v1';

  // Read the whole database object
  function load() {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  }
  // Save the whole database object
  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }
  // Make a new unique id for a row (simple counter per table)
  function nextId(table) {
    const db = get();
    const rows = db[table];
    return rows.length ? Math.max(...rows.map(r => r.id)) + 1 : 1;
  }

  let cache = null;
  function get() {
    if (!cache) cache = load();
    return cache;
  }
  function commit() { save(cache); }

  // ----- Generic CRUD helpers for any table -----
  function all(table) { return get()[table]; }
  function find(table, id) { return get()[table].find(r => r.id === Number(id)) || null; }
  function insert(table, row) {
    const data = { ...row, id: nextId(table), createdAt: new Date().toISOString() };
    get()[table].push(data);
    commit();
    return data;
  }
  function update(table, id, changes) {
    const rows = get()[table];
    const i = rows.findIndex(r => r.id === Number(id));
    if (i === -1) return null;
    rows[i] = { ...rows[i], ...changes, id: rows[i].id };
    commit();
    return rows[i];
  }
  function remove(table, id) {
    const db = get();
    db[table] = db[table].filter(r => r.id !== Number(id));
    commit();
  }

  // ----- Password hashing (never store plain passwords) -----
  // Uses SHA-256 with a random salt, from the browser's crypto API.
  async function hashPassword(password, salt) {
    const enc = new TextEncoder().encode(salt + ':' + password);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function randomSalt() {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ----- Calculation helpers (the "math" the teacher checks) -----
  // Fee totals: sum of amount for a student's fee rows, and paid/due.
  function feeSummary(rows) {
    const total = rows.reduce((s, f) => s + Number(f.amount || 0), 0);
    const paid = rows.reduce((s, f) => s + Number(f.paid || 0), 0);
    return { total, paid, due: total - paid };
  }
  // Attendance %: present days (Present = 1, Late = 1, Absent = 0, Leave = 0) / total days * 100
  function attendancePercent(rows) {
    if (!rows.length) return 0;
    const counted = rows.filter(r => r.status === 'Present' || r.status === 'Late').length;
    return Math.round((counted / rows.length) * 1000) / 10; // one decimal place
  }
  // Exam percentage: obtained total / max total * 100
  function resultSummary(rows) {
    const obtained = rows.reduce((s, r) => s + Number(r.marks || 0), 0);
    const max = rows.reduce((s, r) => s + Number(r.maxMarks || 0), 0);
    const pct = max ? Math.round((obtained / max) * 1000) / 10 : 0;
    const failed = rows.some(r => Number(r.marks) < Number(r.passMarks || 0));
    return { obtained, max, pct, grade: gradeFor(pct), status: failed ? 'Fail' : 'Pass' };
  }
  function gradeFor(p) {
    if (p >= 90) return 'A+';
    if (p >= 80) return 'A';
    if (p >= 70) return 'B';
    if (p >= 60) return 'C';
    if (p >= 50) return 'D';
    return 'F';
  }

  // ----- Seed data: created the first time the app opens -----
  async function seed() {
    if (load()) { cache = load(); return; }
    const now = new Date();
    const yr = now.getFullYear();
    const salt1 = randomSalt(), salt2 = randomSalt(), salt3 = randomSalt(), salt4 = randomSalt();

    const users = [
      { id: 1, username: 'admin', role: 'admin', name: 'Principal Admin', salt: salt1, hash: await hashPassword('admin123', salt1), studentId: null },
      { id: 2, username: 'teacher1', role: 'teacher', name: 'Ms. Sara Khan', salt: salt2, hash: await hashPassword('teacher123', salt2), studentId: null },
      { id: 3, username: 'student1', role: 'student', name: 'Ali Ahmed', salt: salt3, hash: await hashPassword('student123', salt3), studentId: 1 },
      { id: 4, username: 'parent1', role: 'parent', name: 'Mr. Ahmed', salt: salt4, hash: await hashPassword('parent123', salt4), studentId: 1 }
    ];

    const classes = [
      { id: 1, name: 'Class 5', section: 'A', teacher: 'Ms. Sara Khan', capacity: 30 },
      { id: 2, name: 'Class 6', section: 'B', teacher: 'Mr. Imran Ali', capacity: 30 }
    ];

    const students = [
      { id: 1, rollNo: 'S001', name: 'Ali Ahmed', gender: 'Male', dob: '2014-03-12', classId: 1, parentName: 'Mr. Ahmed', phone: '0300-1111111', address: 'Lahore', admissionDate: `${yr}-04-01`, status: 'Active' },
      { id: 2, rollNo: 'S002', name: 'Zara Noor', gender: 'Female', dob: '2014-07-22', classId: 1, parentName: 'Mrs. Noor', phone: '0300-2222222', address: 'Karachi', admissionDate: `${yr}-04-02`, status: 'Active' },
      { id: 3, rollNo: 'S003', name: 'Hamza Raza', gender: 'Male', dob: '2013-11-05', classId: 2, parentName: 'Mr. Raza', phone: '0300-3333333', address: 'Islamabad', admissionDate: `${yr}-04-03`, status: 'Active' }
    ];

    // Attendance: last 5 school days for each student
    const attendance = [];
    const statuses = ['Present', 'Present', 'Absent', 'Present', 'Late'];
    let aid = 1;
    for (const s of students) {
      statuses.forEach((st, i) => {
        const d = new Date(now); d.setDate(now.getDate() - (5 - i));
        attendance.push({ id: aid++, studentId: s.id, classId: s.classId, date: d.toISOString().slice(0, 10), status: st });
      });
    }

    // Fees: tuition + transport per student, with partial payments
    const fees = [
      { id: 1, studentId: 1, title: 'Tuition Fee', month: 'April', amount: 5000, paid: 5000, dueDate: `${yr}-04-10` },
      { id: 2, studentId: 1, title: 'Transport Fee', month: 'April', amount: 1500, paid: 0, dueDate: `${yr}-04-10` },
      { id: 3, studentId: 2, title: 'Tuition Fee', month: 'April', amount: 5000, paid: 2000, dueDate: `${yr}-04-10` },
      { id: 4, studentId: 3, title: 'Tuition Fee', month: 'April', amount: 5500, paid: 5500, dueDate: `${yr}-04-10` }
    ];

    const exams = [
      { id: 1, name: 'Mid Term', classId: 1, subject: 'Math', date: `${yr}-06-10`, maxMarks: 100, passMarks: 40 },
      { id: 2, name: 'Mid Term', classId: 1, subject: 'English', date: `${yr}-06-11`, maxMarks: 100, passMarks: 40 },
      { id: 3, name: 'Mid Term', classId: 2, subject: 'Science', date: `${yr}-06-12`, maxMarks: 100, passMarks: 40 }
    ];

    const results = [
      { id: 1, examId: 1, studentId: 1, marks: 86 },
      { id: 2, examId: 2, studentId: 1, marks: 74 },
      { id: 3, examId: 1, studentId: 2, marks: 92 },
      { id: 4, examId: 2, studentId: 2, marks: 38 },
      { id: 5, examId: 3, studentId: 3, marks: 61 }
    ];

    cache = { users, classes, students, attendance, fees, exams, results };
    commit();
  }

  return {
    seed, all, find, insert, update, remove,
    hashPassword, randomSalt,
    feeSummary, attendancePercent, resultSummary, gradeFor,
    reset() { localStorage.removeItem(KEY); cache = null; }
  };
})();