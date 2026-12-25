// Team permissions shared by the admin UI. Server copy: server/team.js
// (server always enforces; UI only hides what a member cannot use).
// manage_team is never assignable — main admin only.

// Granular per-action permissions (AmarDokan360-style matrix). Each key is
// one individual action, e.g. doctors.view vs doctors.delete.
// manage_team is deliberately NOT assignable: main admin only.
export const TEAM_PERMISSION_GROUPS = [
  { group: 'Dashboard', permissions: [
    ['dashboard.view', 'View Dashboard / Stats'],
  ] },
  { group: 'Doctors', permissions: [
    ['doctors.view', 'View Doctor List & Details'],
    ['doctors.create', 'Add New Doctor'],
    ['doctors.edit', 'Edit Doctor Profile'],
    ['doctors.delete', 'Delete Doctor'],
    ['doctors.approve', 'Approve Doctor'],
    ['doctors.reject', 'Reject Doctor Application'],
    ['doctors.suspend', 'Suspend / Reactivate Doctor'],
    ['doctors.reset_password', 'Reset Doctor Password'],
    ['doctors.view_prescriptions', 'View Doctor Prescriptions'],
    ['doctors.view_all', 'View All Doctors (Full List)'],
    ['doctors.edit_all', 'Edit All Doctors'],
  ] },
  { group: 'Doctor Plans / Subscriptions', permissions: [
    ['doctor_plans.view', 'View Doctor Plans'],
    ['doctor_plans.assign', 'Assign / Change Doctor Plan'],
    ['doctor_plans.extend_validity', 'Extend Validity Date'],
    ['doctor_plans.edit_features', 'Toggle Watermark / Footer / QR / Chamber'],
    ['doctor_plans.edit_rx_limit', 'Edit Prescription Limit'],
    ['doctor_plans.reset_usage', 'Reset Prescription Usage'],
    ['doctor_plans.edit_plan_config', 'Edit Plan Packages & Pricing Config'],
  ] },
  { group: 'Landing Doctors (Website)', permissions: [
    ['landing_doctors.view', 'View Landing Doctors'],
    ['landing_doctors.create', 'Add Landing Doctor'],
    ['landing_doctors.edit', 'Edit Landing Doctor'],
    ['landing_doctors.delete', 'Remove Landing Doctor'],
    ['landing_doctors.edit_appointment_link', 'Edit Appointment Link Only'],
  ] },
  { group: 'Doctor Categories', permissions: [
    ['categories.view', 'View Categories'],
    ['categories.create', 'Add Category'],
    ['categories.delete', 'Delete Category'],
  ] },
  { group: 'Pricing Plans (Website)', permissions: [
    ['pricing.view', 'View Pricing Plans'],
    ['pricing.create', 'Add Pricing Plan'],
    ['pricing.edit', 'Edit Pricing Plan / Price'],
    ['pricing.delete', 'Remove Pricing Plan'],
  ] },
  { group: 'Update Alerts', permissions: [
    ['updates.view', 'View Update Alerts'],
    ['updates.publish', 'Publish Update Alert'],
    ['updates.delete', 'Delete Update Alert'],
  ] },
  { group: 'SMS', permissions: [
    ['sms.view_settings', 'View SMS Settings'],
    ['sms.edit_settings', 'Edit SMS Settings / Gateway'],
    ['sms.send', 'Send SMS / Bulk Follow-up'],
  ] },
  { group: 'Reports', permissions: [
    ['reports.view', 'View Reports / Prescription Stats'],
  ] },
  { group: 'System', permissions: [
    ['system.export_database', 'Export / Backup Database'],
    ['system.import_database', 'Import / Restore Database'],
    ['system.edit_catalog', 'Edit Medicine / Investigation Catalog'],
  ] },
];

export const TEAM_PERMISSIONS = TEAM_PERMISSION_GROUPS.flatMap((g) =>
  g.permissions.map(([key]) => key)
);

// Pre-granular coarse permissions (first Team release). Existing members
// keep equivalent access: old keys expand to the granular set below on
// every read, so nobody is locked out and nobody gains new scope.
export const LEGACY_PERMISSION_MAP = {
  view_dashboard: ['dashboard.view', 'doctors.view', 'doctor_plans.view', 'reports.view', 'landing_doctors.view', 'categories.view', 'pricing.view', 'updates.view'],
  manage_doctors: ['doctors.view', 'doctors.create', 'doctors.edit', 'doctors.delete', 'doctors.approve', 'doctors.reject', 'doctors.suspend', 'doctors.reset_password', 'doctors.view_prescriptions'],
  landing_doctors: ['landing_doctors.view', 'landing_doctors.create', 'landing_doctors.edit', 'landing_doctors.delete', 'landing_doctors.edit_appointment_link', 'categories.view', 'categories.create'],
  categories: ['categories.view', 'categories.create', 'categories.delete', 'landing_doctors.view'],
  pricing_plans: ['pricing.view', 'pricing.create', 'pricing.edit', 'pricing.delete'],
  update_alerts: ['updates.view', 'updates.publish', 'updates.delete'],
  sms_settings: ['sms.view_settings', 'sms.edit_settings', 'sms.send'],
  doctor_plans: ['doctor_plans.view', 'doctor_plans.assign', 'doctor_plans.extend_validity', 'doctor_plans.edit_features', 'doctor_plans.edit_rx_limit', 'doctor_plans.reset_usage', 'doctor_plans.edit_plan_config'],
  system_settings: ['system.export_database', 'system.import_database', 'system.edit_catalog'],
  view_reports: ['reports.view', 'doctors.view', 'doctors.view_prescriptions'],
};

export function expandPermissions(list) {
  if (!Array.isArray(list)) return [];
  const out = new Set();
  for (const p of list) {
    if (TEAM_PERMISSIONS.includes(p)) out.add(p);
    else if (LEGACY_PERMISSION_MAP[p]) LEGACY_PERMISSION_MAP[p].forEach((g) => out.add(g));
  }
  // Scope-override implications: viewing/editing ALL doctors is useless
  // without the basic view/edit actions, and edit-all implies view-all.
  // These two are never in role presets or legacy maps (default OFF);
  // only the main admin can grant them per team member.
  if (out.has('doctors.view_all')) {
    out.add('doctors.view');
    out.add('landing_doctors.view');
  }
  if (out.has('doctors.edit_all')) {
    out.add('doctors.view_all');
    out.add('doctors.view');
    out.add('doctors.edit');
    out.add('landing_doctors.view');
    out.add('landing_doctors.edit');
  }
  return TEAM_PERMISSIONS.filter((p) => out.has(p));
}

export const TEAM_ROLE_PRESETS = {
  // Near-all: everything except System (database export/import, catalog)
  // and team management (never delegable).
  sub_admin: [
  'dashboard.view',
  'doctors.view',
  'doctors.create',
  'doctors.edit',
  'doctors.delete',
  'doctors.approve',
  'doctors.reject',
  'doctors.suspend',
  'doctors.reset_password',
  'doctors.view_prescriptions',
  'doctor_plans.view',
  'doctor_plans.assign',
  'doctor_plans.extend_validity',
  'doctor_plans.edit_features',
  'doctor_plans.edit_rx_limit',
  'doctor_plans.reset_usage',
  'doctor_plans.edit_plan_config',
  'landing_doctors.view',
  'landing_doctors.create',
  'landing_doctors.edit',
  'landing_doctors.delete',
  'landing_doctors.edit_appointment_link',
  'categories.view',
  'categories.create',
  'categories.delete',
  'pricing.view',
  'pricing.create',
  'pricing.edit',
  'pricing.delete',
  'updates.view',
  'updates.publish',
  'updates.delete',
  'sms.view_settings',
  'sms.edit_settings',
  'sms.send',
  'reports.view'
],
  // Marketing: website doctors/categories, publish updates, view pricing,
  // dashboard and reports. No doctor account changes, no deletes, no SMS,
  // no pricing edits, no system.
  marketing_officer: [
  'dashboard.view',
  'doctors.view',
  'landing_doctors.view',
  'landing_doctors.create',
  'landing_doctors.edit',
  'landing_doctors.edit_appointment_link',
  'categories.view',
  'categories.create',
  'pricing.view',
  'updates.view',
  'updates.publish',
  'reports.view'
]
};

export const TEAM_PERMISSION_LABELS = TEAM_PERMISSION_GROUPS.flatMap((g) => g.permissions);

export const TEAM_ROLE_LABELS = {
  sub_admin: 'Sub Admin',
  marketing_officer: 'Marketing Officer'
};

// adminUser: main admin has role 'admin' (all permissions); team members
// have role 'team' + permissions array from login (legacy coarse keys are
// expanded here too, matching the server).
export function adminCan(adminUser, permission) {
  if (!adminUser) return false;
  if (adminUser.role === 'admin') return true;
  if (adminUser.role === 'team') {
    return expandPermissions(adminUser.permissions).includes(permission);
  }
  return false;
}

export function isMainAdmin(adminUser) {
  return adminUser?.role === 'admin';
}

// Data scoping: main admin sees every doctor; a team member only the
// doctors they added (createdBy stamped by the server gateway; legacy
// doctors without a creator are main-admin only), unless the main admin
// granted them doctors.view_all / doctors.edit_all. The server enforces
// this on every read/write — these helpers only keep local caches /
// merged local lists from showing foreign doctors in the panel.
export function adminScopeId(adminUser) {
  if (!adminUser) return '';
  return adminUser.role === 'admin' ? 'admin_master' : String(adminUser.id || '');
}

export function isOwnDoctorRecord(adminUser, record) {
  if (isMainAdmin(adminUser)) return true;
  if (adminUser?.role !== 'team') return false;
  return Boolean(record?.createdBy) && record.createdBy === adminScopeId(adminUser);
}

export function canViewAllDoctors(adminUser) {
  return adminCan(adminUser, 'doctors.view_all') || adminCan(adminUser, 'doctors.edit_all');
}

export function scopeDoctorRecords(adminUser, records) {
  const list = Array.isArray(records) ? records : [];
  return canViewAllDoctors(adminUser) ? list : list.filter((r) => isOwnDoctorRecord(adminUser, r));
}
