// Data layer used by every page.
// Authentication, the developer profile, skills and CV upload talk to the FastAPI backend.
// Jobs, GitHub, applications and the recruiter/admin screens still use the browser store.

import { load, save, uid, getSession, setSession, clearSession, getToken, setToken, clearToken } from './store.js';
import { verificationRows } from '../lib/verify.js';

const fail = (message) => {
  throw new Error(message);
};
const clean = (v) => String(v ?? '').trim();
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, typeof obj[k] === 'string' ? clean(obj[k]) : obj[k]]));

const DEV_FIELDS = ['fullName', 'title', 'bio', 'education', 'experience', 'location', 'contact'];
const REC_FIELDS = ['recruiterName', 'companyName', 'description', 'industry', 'website', 'contact', 'location'];

// ---------- backend connection ----------
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Turns FastAPI error bodies (string or validation list) into one readable message.
function errorMessage(body, status) {
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => `${(d.loc || []).filter((x) => x !== 'body').join(' ')}: ${String(d.msg || '').replace(/^Value error, /, '')}`).join('; ');
  }
  if (status >= 500) return 'The server had a problem. Please try again.';
  return 'Something went wrong. Please try again.';
}

async function request(path, { method = 'GET', json, form, auth = true } = {}) {
  const headers = {};
  const token = getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body });
  } catch {
    throw new ApiError('Cannot reach the Skillora server. Check your connection and make sure the backend is running.', 0);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    // A rejected token means the session ended (logout elsewhere, expiry, password change, deactivation).
    if (res.status === 401 && auth && token) {
      clearToken();
      clearSession();
      window.dispatchEvent(new Event('skillora:session-ended'));
    }
    throw new ApiError(errorMessage(data, res.status), res.status);
  }
  return data;
}

// ---------- mapping between backend rows and the shapes the pages use ----------
const SOURCE_LABEL = { cv: 'CV', github: 'GitHub', manual: 'Manual' };
const SOURCE_KEY = { CV: 'cv', GitHub: 'github', Manual: 'manual' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Frontend profile field -> backend profile field
const DEV_TO_API = { fullName: 'name', title: 'title', bio: 'bio', education: 'education', experience: 'experience', location: 'location', contact: 'contact' };

const localUserId = (id) => `u${id}`;

// Keeps a copy of the signed-in account in the browser store so the screens that
// are not on the backend yet (jobs, GitHub, applications, recruiter/admin) keep working.
function mirror(user, backendProfile, skillRows, recruiterProfile) {
  const db = load();
  const uidLocal = localUserId(user.user_id ?? user.id);
  let u = db.users.find((x) => x.id === uidLocal);
  if (!u) {
    u = { id: uidLocal, email: user.email, role: user.role, status: 'active', createdAt: new Date().toISOString() };
    db.users.push(u);
  }
  u.email = user.email;
  u.role = user.role;
  u.status = 'active';
  if (user.name) u.name = user.name;

  let profile = null;
  if (user.role === 'developer' && backendProfile) {
    let dev = db.developers.find((d) => d.userId === uidLocal);
    if (!dev) {
      dev = { id: `d${backendProfile.id}`, userId: uidLocal, github: null, analysis: null };
      db.developers.push(dev);
    }
    const rows = skillRows || [];
    Object.assign(dev, {
      fullName: backendProfile.name || '',
      title: backendProfile.title || '',
      bio: backendProfile.bio || '',
      education: backendProfile.education || '',
      experience: backendProfile.experience || '',
      location: backendProfile.location || '',
      contact: backendProfile.contact || '',
      skills: rows.map((r) => r.name),
      skillSources: Object.fromEntries(rows.map((r) => [r.name, SOURCE_LABEL[r.source] || 'Manual'])),
      cv: backendProfile.cv_filename
        ? { fileName: backendProfile.cv_filename, uploadedAt: backendProfile.cv_uploaded_at ? `${backendProfile.cv_uploaded_at}Z` : null, skillCount: rows.filter((r) => r.source === 'cv').length }
        : null,
    });
    profile = dev;
  } else if (user.role === 'recruiter') {
    let rec = db.recruiters.find((r) => r.userId === uidLocal);
    if (!rec) {
      rec = { id: `r${user.user_id ?? user.id}`, userId: uidLocal, recruiterName: '', companyName: '', description: '', industry: '', website: '', contact: '', location: '', approval: { status: 'draft', feedback: '', submittedAt: null } };
      db.recruiters.push(rec);
    }
    rec.recruiterName = user.name || rec.recruiterName;
    if (recruiterProfile?.company_name) rec.companyName = recruiterProfile.company_name;
    if (recruiterProfile?.company_website && !rec.website) rec.website = recruiterProfile.company_website;
    if (recruiterProfile?.company_location && !rec.location) rec.location = recruiterProfile.company_location;
    if (recruiterProfile?.company_description && !rec.description) rec.description = recruiterProfile.company_description;
    profile = rec;
  }
  save(db);
  setSession(uidLocal);
  return { user: { id: uidLocal, email: user.email, role: user.role, name: user.name }, profile };
}

// Loads the developer profile from the backend; creates it on first sign-in (SRS: Build Profile).
async function loadDeveloper(user) {
  // Both requests start together; on a first sign-in the profile does not exist yet, so it is created.
  const [profileResult, skillsResult] = await Promise.allSettled([request('/profile'), request('/profile/skills')]);
  if (profileResult.status === 'fulfilled' && skillsResult.status === 'fulfilled') {
    return { profile: profileResult.value, skills: skillsResult.value };
  }
  const failure = profileResult.status === 'rejected' ? profileResult.reason : skillsResult.reason;
  if (failure.status !== 404) throw failure;
  const profile = await request('/profile', { method: 'POST', json: { name: user.name } });
  return { profile, skills: await request('/profile/skills') };
}

async function loadSession(user) {
  if (user.role === 'developer') {
    const { profile, skills } = await loadDeveloper(user);
    return mirror(user, profile, skills);
  }
  if (user.role === 'recruiter') {
    let rp = null;
    try {
      rp = await request('/recruiter/profile');
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    return mirror(user, null, null, rp);
  }
  return mirror(user, null, null);
}

// ---------- authentication ----------
export async function register({ role, fullName, email, password, companyName }) {
  const mail = clean(email).toLowerCase();
  if (!['developer', 'recruiter'].includes(role)) fail('Select a role.');
  if (!clean(fullName) || !mail || !password) fail('Fill in all required fields.');
  if (clean(fullName).length < 2) fail('Enter your full name (at least 2 characters).');
  if (!EMAIL_RE.test(mail)) fail('Enter a valid email address.');
  passwordProblem(password);
  if (role === 'recruiter' && clean(companyName).length < 2) fail('Enter your company name.');

  await request('/auth/register', {
    method: 'POST',
    auth: false,
    json: { name: clean(fullName), email: mail, password, role, company_name: role === 'recruiter' ? clean(companyName) : null },
  });
  return login(mail, password);
}

export function passwordProblem(password) {
  if (password.length < 8) fail('Password must be at least 8 characters.');
  if (password.length > 128) fail('Password must be at most 128 characters.');
  if (!/[A-Z]/.test(password)) fail('Password must contain at least one uppercase letter.');
  if (!/[a-z]/.test(password)) fail('Password must contain at least one lowercase letter.');
  if (!/\d/.test(password)) fail('Password must contain at least one number.');
  if (!/[^A-Za-z0-9\s]/.test(password)) fail('Password must contain at least one special character (e.g. @, #, !, $).');
}

export async function login(email, password, { admin = false } = {}) {
  const mail = clean(email).toLowerCase();
  if (!mail || !password) fail('Enter your email and password.');
  if (!EMAIL_RE.test(mail)) fail('Enter a valid email address.');
  const res = await request(admin ? '/auth/admin/login' : '/auth/login', { method: 'POST', auth: false, json: { email: mail, password } });
  setToken(res.access_token);
  try {
    const session = await loadSession({ user_id: res.user_id, name: res.name, role: res.role, email: mail });
    return { ...session.user, session };
  } catch (e) {
    clearToken();
    clearSession();
    throw e;
  }
}

// Restores the session after a page reload by asking the backend who the token belongs to.
export async function restoreSession() {
  if (!getToken()) return null;
  try {
    const me = await request('/auth/me');
    return await loadSession({ user_id: me.user_id, name: me.name, role: me.role, email: me.email });
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      clearToken();
      clearSession();
      return null;
    }
    throw e;
  }
}

export async function logout() {
  try {
    if (getToken()) await request('/auth/logout', { method: 'POST' });
  } catch {
    // The token is dropped locally even if the server could not be reached.
  }
  clearToken();
  clearSession();
}

export async function forgotPassword(email) {
  const mail = clean(email).toLowerCase();
  if (!EMAIL_RE.test(mail)) fail('Enter a valid email address.');
  const res = await request('/auth/forgot-password', { method: 'POST', auth: false, json: { email: mail } });
  return res.message;
}

export async function resetPassword(token, newPassword) {
  if (!clean(token)) fail('Enter the reset token from your email.');
  passwordProblem(newPassword);
  const res = await request('/auth/reset-password', { method: 'POST', auth: false, json: { token: clean(token), new_password: newPassword } });
  return res.message;
}

// Changing the password ends every session, so the user signs in again afterwards.
export async function changePassword(currentPassword, newPassword) {
  if (!currentPassword) fail('Enter your current password.');
  passwordProblem(newPassword);
  if (currentPassword === newPassword) fail('The new password must be different from the current one.');
  const res = await request('/auth/change-password', { method: 'POST', json: { current_password: currentPassword, new_password: newPassword } });
  clearToken();
  clearSession();
  return res.message;
}

// Synchronous view of the mirrored session (used by code that already has a signed-in user).
export function getCurrent() {
  const id = getSession();
  if (!id || !getToken()) return null;
  const db = load();
  const user = db.users.find((u) => u.id === id);
  if (!user || user.status !== 'active') return null;
  const profile = user.role === 'developer' ? db.developers.find((d) => d.userId === id) : user.role === 'recruiter' ? db.recruiters.find((r) => r.userId === id) : null;
  return { user: { id: user.id, email: user.email, role: user.role, name: user.name }, profile };
}

const withUser = (db, rec) => {
  const u = db.users.find((x) => x.id === rec.userId);
  return { ...rec, email: u?.email ?? '', status: u?.status ?? 'active' };
};

// ---------- developers ----------
export async function listDevelopers() {
  const db = load();
  return db.developers.map((d) => withUser(db, d));
}

export async function updateDeveloper(id, patch) {
  const db = load();
  const dev = db.developers.find((d) => d.id === id);
  if (!dev) fail('Developer not found.');

  const body = {};
  Object.entries(DEV_TO_API).forEach(([key, apiKey]) => {
    if (key in patch) body[apiKey] = clean(patch[key]);
  });
  if ('fullName' in body && !body.name) fail('Full name is required.');
  if (Object.keys(body).length) await request('/profile', { method: 'PUT', json: body });

  if (Array.isArray(patch.skills)) {
    const sources = {};
    Object.entries({ ...(dev.skillSources || {}), ...(patch.sources || {}) }).forEach(([name, label]) => {
      sources[name] = SOURCE_KEY[label] || 'manual';
    });
    await request('/profile/skills', { method: 'PUT', json: { skills: patch.skills, sources } });
  }

  const me = getCurrent();
  const [profile, skills] = await Promise.all([request('/profile'), request('/profile/skills')]);
  const session = mirror({ user_id: dev.userId.slice(1), email: me?.user.email, role: 'developer', name: profile.name }, profile, skills);
  return withUser(load(), session.profile);
}

export async function setUserStatus(userId, status) {
  const db = load();
  const user = db.users.find((u) => u.id === userId);
  if (!user) fail('Account not found.');
  if (user.role === 'admin') fail('The administrator account cannot be deactivated.');
  user.status = status === 'active' ? 'active' : 'inactive';
  save(db);
}

// ---------- GitHub data (pulled in the browser, stored per developer) ----------
export async function saveRepos(devId, { username, repos }) {
  const db = load();
  const dev = db.developers.find((d) => d.id === devId);
  if (!dev) fail('Developer not found.');
  const previous = new Map((dev.github?.repos || []).map((r) => [r.id, r.selected]));
  dev.github = { username, pulledAt: new Date().toISOString(), repos: repos.map((r) => ({ ...r, selected: previous.has(r.id) ? previous.get(r.id) : !r.fork && !r.archived })) };
  save(db);
}

export async function setRepoSelection(devId, repoId, selected) {
  const db = load();
  const dev = db.developers.find((d) => d.id === devId);
  const repo = dev?.github?.repos.find((r) => r.id === repoId);
  if (!repo) fail('Repository not found.');
  repo.selected = selected;
  save(db);
}

export async function disconnectGithub(devId) {
  const db = load();
  const dev = db.developers.find((d) => d.id === devId);
  if (!dev) fail('Developer not found.');
  dev.github = null;
  dev.analysis = null;
  save(db);
}

export async function saveAnalysis(devId, analysis) {
  const db = load();
  const dev = db.developers.find((d) => d.id === devId);
  if (!dev) fail('Developer not found.');
  dev.analysis = analysis;
  save(db);
}

// ---------- recruiters / companies ----------
export async function listRecruiters() {
  const db = load();
  return db.recruiters.map((r) => withUser(db, r));
}

export async function updateRecruiter(id, patch) {
  const db = load();
  const rec = db.recruiters.find((r) => r.id === id);
  if (!rec) fail('Recruiter not found.');
  const next = pick(patch, REC_FIELDS);
  if ('companyName' in next && !next.companyName) fail('Company name is required.');
  if ('recruiterName' in next && !next.recruiterName) fail('Recruiter name is required.');
  Object.assign(rec, next);
  save(db);
  return withUser(db, rec);
}

export async function submitCompany(id) {
  const db = load();
  const rec = db.recruiters.find((r) => r.id === id);
  if (!rec) fail('Recruiter not found.');
  if (!['draft', 'needs_update'].includes(rec.approval.status)) fail('This profile has already been submitted.');
  if (!rec.companyName || !rec.description) fail('Add the company name and description before submitting.');
  rec.approval = { status: 'pending', feedback: '', submittedAt: new Date().toISOString() };
  save(db);
}

export async function reviewCompany(id, decision, feedback = '') {
  const db = load();
  const rec = db.recruiters.find((r) => r.id === id);
  if (!rec) fail('Recruiter not found.');
  if (rec.approval.status !== 'pending') fail('Only submitted companies can be reviewed.');
  if (decision === 'needs_update' && !clean(feedback)) fail('Add feedback so the recruiter knows what to update.');
  rec.approval = { ...rec.approval, status: decision === 'approved' ? 'approved' : 'needs_update', feedback: decision === 'approved' ? '' : clean(feedback), reviewedAt: new Date().toISOString() };
  save(db);
}

// ---------- skill catalogue ----------
export const skillUsage = (db, name) => db.developers.filter((d) => d.skills.some((s) => s.toLowerCase() === name.toLowerCase())).length;

// Developers and recruiters read the approved catalogue from the backend (and keep a copy for the
// screens that validate against it); the admin screen still manages its own list.
async function syncCatalogue() {
  const rows = await request('/profile/catalogue');
  const db = load();
  const known = new Map(db.skills.map((s) => [s.name.toLowerCase(), s]));
  rows.forEach((r) => {
    if (!known.has(r.name.toLowerCase())) db.skills.push({ id: uid(), name: r.name, category: 'Skill' });
  });
  save(db);
}

export async function listSkills() {
  if (getToken() && getCurrent()?.user.role !== 'admin') {
    try {
      await syncCatalogue();
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) throw e;
    }
  }
  const db = load();
  return db.skills.map((s) => ({ ...s, usage: skillUsage(db, s.name) })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function addSkill({ name, category }) {
  const db = load();
  const n = clean(name);
  if (!n) fail('Enter a skill name.');
  if (db.skills.some((s) => s.name.toLowerCase() === n.toLowerCase())) fail('This skill already exists.');
  db.skills.push({ id: uid(), name: n, category: clean(category) || 'Other' });
  save(db);
}

export async function updateSkill(id, { name, category }) {
  const db = load();
  const skill = db.skills.find((s) => s.id === id);
  if (!skill) fail('Skill not found.');
  const n = clean(name);
  if (!n) fail('Enter a skill name.');
  if (db.skills.some((s) => s.id !== id && s.name.toLowerCase() === n.toLowerCase())) fail('Another skill already uses this name.');
  const old = skill.name;
  skill.name = n;
  skill.category = clean(category) || 'Other';
  if (old !== n) {
    db.developers.forEach((d) => {
      d.skills = d.skills.map((s) => (s === old ? n : s));
      if (d.skillSources?.[old]) {
        d.skillSources[n] = d.skillSources[old];
        delete d.skillSources[old];
      }
      if (d.analysis?.evidence?.[old]) {
        d.analysis.evidence[n] = d.analysis.evidence[old];
        delete d.analysis.evidence[old];
      }
    });
  }
  save(db);
}

export async function deleteSkill(id) {
  const db = load();
  const skill = db.skills.find((s) => s.id === id);
  if (!skill) fail('Skill not found.');
  const used = skillUsage(db, skill.name);
  if (used > 0) fail(`"${skill.name}" is on ${used} developer profile${used > 1 ? 's' : ''}. Remove it from those profiles first.`);
  db.skills = db.skills.filter((s) => s.id !== id);
  save(db);
}

// ---------- statistics (always counted from stored data) ----------
export async function getStats() {
  const db = load();
  const approvals = { draft: 0, pending: 0, approved: 0, needs_update: 0 };
  db.recruiters.forEach((r) => {
    approvals[r.approval.status] += 1;
  });
  const counts = new Map();
  db.developers.forEach((d) => d.skills.forEach((s) => counts.set(s, (counts.get(s) || 0) + 1)));
  const topSkills = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  let verified = 0;
  let total = 0;
  const analyzed = db.developers.filter((d) => d.analysis);
  analyzed.forEach((d) =>
    verificationRows(d).forEach((r) => {
      total += 1;
      if (r.status === 'verified') verified += 1;
    })
  );
  return {
    developers: db.developers.length,
    recruiters: db.recruiters.length,
    skills: db.skills.length,
    approvals,
    connectedGithub: db.developers.filter((d) => d.github).length,
    analyzedDevelopers: analyzed.length,
    verified,
    claimedInAnalyzed: total,
    topSkills,
  };
}

export async function getAdminStatistics({ from = '', to = '' } = {}) {
  const start = from ? Date.parse(`${from}T00:00:00.000Z`) : -Infinity;
  const end = to ? Date.parse(`${to}T00:00:00.000Z`) + 86400000 : Infinity;
  if ((from && !Number.isFinite(start)) || (to && !Number.isFinite(end)) || start >= end) {
    fail('Enter a valid date range.');
  }

  const inRange = (value) => {
    if (!from && !to) return true;
    const time = value ? Date.parse(value) : NaN;
    return Number.isFinite(time) && time >= start && time < end;
  };
  const db = load();
  const users = new Map(db.users.map((user) => [user.id, user]));
  const developers = db.developers.filter((dev) => inRange(users.get(dev.userId)?.createdAt));
  const recruiters = db.recruiters.filter((rec) => inRange(users.get(rec.userId)?.createdAt));
  const jobs = db.jobs.filter((job) => inRange(job.createdAt || job.postedAt));
  const applications = db.applications.filter((application) => inRange(application.appliedAt));
  const skillCounts = new Map();
  developers.forEach((dev) => dev.skills.forEach((skill) => skillCounts.set(skill, (skillCounts.get(skill) || 0) + 1)));

  let verified = 0;
  let claimedInAnalyzed = 0;
  let analyzedDevelopers = 0;
  developers.forEach((dev) => {
    if (!dev.analysis) return;
    analyzedDevelopers += 1;
    verificationRows(dev).forEach((row) => {
      claimedInAnalyzed += 1;
      if (row.status === 'verified') verified += 1;
    });
  });

  const activityByMonth = new Map();
  const addActivity = (date, key) => {
    if (!date || !Number.isFinite(Date.parse(date))) return;
    const month = date.slice(0, 7);
    if (!activityByMonth.has(month)) activityByMonth.set(month, { month, developers: 0, recruiters: 0, jobs: 0, applications: 0 });
    activityByMonth.get(month)[key] += 1;
  };
  developers.forEach((dev) => addActivity(users.get(dev.userId)?.createdAt, 'developers'));
  recruiters.forEach((rec) => addActivity(users.get(rec.userId)?.createdAt, 'recruiters'));
  jobs.forEach((job) => addActivity(job.createdAt || job.postedAt, 'jobs'));
  applications.forEach((application) => addActivity(application.appliedAt, 'applications'));

  return {
    developers: developers.length,
    recruiters: recruiters.length,
    jobs: jobs.length,
    applications: applications.length,
    connectedGithub: developers.filter((dev) => dev.github).length,
    analyzedDevelopers,
    verified,
    unverified: claimedInAnalyzed - verified,
    claimedInAnalyzed,
    topSkills: [...skillCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8),
    activity: [...activityByMonth.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
  };
}

// ---------- CV (uploaded to the backend: text extraction, OCR for scans, skill and profile extraction) ----------
const MAX_CV_BYTES = 5 * 1024 * 1024;

// Step 1: send the PDF. The backend returns what it found; nothing is added to the profile yet.
export async function uploadCv(file) {
  if (!file) fail('Choose a file first.');
  if (!file.name.toLowerCase().endsWith('.pdf')) fail('Unsupported file type. Upload a PDF CV.');
  if (file.size > MAX_CV_BYTES) fail('The file is larger than 5 MB.');
  if (file.size === 0) fail('The file is empty.');
  const form = new FormData();
  form.append('file', file);
  const res = await request('/profile/cv?apply=false', { method: 'POST', form });
  return { fileName: res.filename || file.name, skills: res.extracted_skills, info: res.extracted_profile || {} };
}

// ---------- profile picture (developers and recruiters) ----------
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

// Returns the picture as a data: URL, or null when none is uploaded.
export async function getPicture() {
  return (await request('/profile/picture')).picture || null;
}

export async function uploadPicture(file) {
  if (!file) fail('Choose a picture first.');
  const ext = file.name.toLowerCase().split('.').pop();
  const typeOk = !file.type || ['image/jpeg', 'image/png'].includes(file.type);
  if (!['jpg', 'jpeg', 'png'].includes(ext) || !typeOk) fail('Only JPG, JPEG and PNG pictures are supported.');
  if (file.size === 0) fail('The file is empty.');
  if (file.size > MAX_PICTURE_BYTES) fail('The picture is too large. Choose an image up to 5 MB.');
  const form = new FormData();
  form.append('file', file);
  return (await request('/profile/picture', { method: 'PUT', form })).picture || null;
}

export async function removePicture() {
  await request('/profile/picture', { method: 'DELETE' });
  return null;
}

// Step 2: apply the reviewed skills and profile information to the developer profile.
export async function confirmCv(devId, { skills, info = {} }) {
  await request('/profile/cv/confirm', { method: 'POST', json: { skills, profile: info } });
  return updateDeveloper(devId, {});
}

// ---------- jobs, applications, notifications ----------
// Jobs are created by recruiters (recruiter module). Developers only see published jobs of approved companies.
const visibleJobs = (db) =>
  db.jobs
    .filter((j) => j.status === 'published')
    .map((j) => ({ job: j, rec: db.recruiters.find((r) => r.id === j.recruiterId) }))
    .filter(({ rec }) => rec && rec.approval.status === 'approved')
    .map(({ job, rec }) => ({ ...job, companyName: rec.companyName, recruiterName: rec.recruiterName }));

export async function listJobs() {
  return visibleJobs(load()).sort((a, b) => new Date(b.postedAt) - new Date(a.postedAt));
}

export async function getJob(id) {
  const job = visibleJobs(load()).find((j) => j.id === id);
  if (!job) fail('This job is no longer available.');
  return job;
}

export async function listApplications(devId) {
  const db = load();
  const jobs = new Map(db.jobs.map((j) => [j.id, j]));
  return db.applications
    .filter((a) => a.developerId === devId)
    .map((a) => {
      const job = jobs.get(a.jobId);
      const rec = job && db.recruiters.find((r) => r.id === job.recruiterId);
      return { ...a, job: job ? { ...job, companyName: rec?.companyName || '—' } : null };
    })
    .sort((a, b) => new Date(b.appliedAt) - new Date(a.appliedAt));
}

export async function applyForJob(devId, jobId) {
  const db = load();
  const dev = db.developers.find((d) => d.id === devId);
  if (!dev) fail('Developer not found.');
  if (!visibleJobs(db).some((j) => j.id === jobId)) fail('This job is no longer available.');
  if (db.applications.some((a) => a.developerId === devId && a.jobId === jobId)) fail('You have already applied for this job.');
  db.applications.push({ id: uid(), jobId, developerId: devId, appliedAt: new Date().toISOString(), status: 'applied' });
  save(db);
}

export async function listNotifications(devId) {
  return load().notifications.filter((n) => n.developerId === devId).sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
}

export async function markNotificationRead(id, read = true) {
  const db = load();
  const n = db.notifications.find((x) => x.id === id);
  if (n) n.read = read;
  save(db);
}

// ---------- recruiter: job posts ----------
const recOf = (db, id) => db.recruiters.find((r) => r.id === id);
const ownJob = (db, jobId, recId) => {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job || job.recruiterId !== recId) fail('Job not found.');
  return job;
};
const catalogueSkills = (db, list) => {
  const cat = new Map(db.skills.map((s) => [s.name.toLowerCase(), s.name]));
  return [...new Set((list || []).map((s) => cat.get(String(s).toLowerCase())).filter(Boolean))];
};

export async function listRecruiterJobs(recId) {
  const db = load();
  return db.jobs
    .filter((j) => j.recruiterId === recId)
    .map((j) => ({
      ...j,
      applicants: db.applications.filter((a) => a.jobId === j.id).length,
      shortlisted: db.decisions.filter((d) => d.jobId === j.id).length,
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function getRecruiterJob(recId, jobId) {
  return ownJob(load(), jobId, recId);
}

// Creates or updates a draft. Saving always returns the job to draft until the requirements are confirmed again.
export async function saveJob(recId, data, jobId = null) {
  const db = load();
  if (!recOf(db, recId)) fail('Recruiter not found.');
  const title = clean(data.title);
  if (!title) fail('Enter a job title.');
  if (!clean(data.description)) fail('Enter a job description.');
  const requiredSkills = catalogueSkills(db, data.requiredSkills);
  const preferredSkills = catalogueSkills(db, data.preferredSkills).filter((s) => !requiredSkills.includes(s));
  const fields = {
    title,
    description: clean(data.description),
    responsibilities: clean(data.responsibilities),
    location: clean(data.location),
    experience: clean(data.experience),
    requiredSkills,
    preferredSkills,
    requirementsFile: data.requirementsFile || null,
    requirementsText: String(data.requirementsText || '').slice(0, 20000),
  };
  let job;
  if (jobId) {
    job = ownJob(db, jobId, recId);
    Object.assign(job, fields, { confirmed: false, status: 'draft' });
  } else {
    job = { id: uid(), recruiterId: recId, ...fields, confirmed: false, status: 'draft', createdAt: new Date().toISOString(), postedAt: null };
    db.jobs.push(job);
  }
  save(db);
  return job;
}

const publish = (job) => {
  job.status = 'published';
  job.postedAt = new Date().toISOString();
};

export async function confirmRequirements(recId, jobId) {
  const db = load();
  const job = ownJob(db, jobId, recId);
  if (job.requiredSkills.length === 0) fail('Add at least one required skill before confirming.');
  job.confirmed = true;
  const approved = recOf(db, recId).approval.status === 'approved';
  if (approved) publish(job);
  save(db);
  return { published: approved };
}

export async function setJobStatus(recId, jobId, status) {
  const db = load();
  const job = ownJob(db, jobId, recId);
  if (status === 'published') {
    if (!job.confirmed) fail('Confirm the requirements first.');
    if (recOf(db, recId).approval.status !== 'approved') fail('Your company must be approved before you can publish a job.');
    publish(job);
  } else if (status === 'closed') {
    if (job.status !== 'published') fail('Only published jobs can be closed.');
    job.status = 'closed';
  } else fail('Unknown status.');
  save(db);
}

export async function deleteJob(recId, jobId) {
  const db = load();
  const job = ownJob(db, jobId, recId);
  if (job.status === 'published') fail('Close the job before deleting it.');
  db.jobs = db.jobs.filter((j) => j.id !== jobId);
  db.applications = db.applications.filter((a) => a.jobId !== jobId);
  db.decisions = db.decisions.filter((d) => d.jobId !== jobId);
  save(db);
}

// ---------- recruiter: shortlist and decisions ----------
export async function listDecisions(recId) {
  const db = load();
  const ids = new Set(db.jobs.filter((j) => j.recruiterId === recId).map((j) => j.id));
  return db.decisions.filter((d) => ids.has(d.jobId));
}

const syncApplication = (db, jobId, devId, status) => {
  const app = db.applications.find((a) => a.jobId === jobId && a.developerId === devId);
  if (app) app.status = status;
};

export async function shortlistCandidate(recId, jobId, devId) {
  const db = load();
  const job = ownJob(db, jobId, recId);
  if (job.status !== 'published') fail('Publish the job before shortlisting candidates.');
  const dev = db.developers.find((d) => d.id === devId);
  if (!dev) fail('Developer not found.');
  if (db.decisions.some((d) => d.jobId === jobId && d.developerId === devId)) fail('This candidate is already shortlisted.');
  db.decisions.push({ id: uid(), jobId, developerId: devId, status: 'shortlisted', decidedAt: new Date().toISOString() });
  syncApplication(db, jobId, devId, 'shortlisted');
  save(db);
}

// Selected / Rejected: updates the status and sends a notification to the developer.
export async function decideCandidate(recId, jobId, devId, decision) {
  const db = load();
  const job = ownJob(db, jobId, recId);
  if (!['selected', 'rejected'].includes(decision)) fail('Unknown decision.');
  const entry = db.decisions.find((d) => d.jobId === jobId && d.developerId === devId);
  if (!entry) fail('Shortlist the candidate first.');
  if (entry.status !== 'shortlisted') fail('A decision was already sent to this candidate.');
  const company = recOf(db, recId).companyName;
  entry.status = decision;
  entry.decidedAt = new Date().toISOString();
  syncApplication(db, jobId, devId, decision);
  db.notifications.push({
    id: uid(),
    developerId: devId,
    jobId,
    type: decision === 'selected' ? 'Selected' : 'Rejected',
    message:
      decision === 'selected'
        ? `Good news! ${company} selected you for ${job.title}.`
        : `${company} has decided not to move forward with your application for ${job.title}.`,
    sentAt: new Date().toISOString(),
    read: false,
  });
  save(db);
}
