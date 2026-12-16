// Team permissions shared by the admin UI. Server copy: server/team.js
// (server always enforces; UI only hides what a member cannot use).
// manage_team is never assignable — main admin only.

export const TEAM_PERMISSION_LABELS = [
  ['view_dashboard', 'View Dashboard / Stats'],
  ['manage_doctors', 'Manage Doctors (approve, edit, delete)'],
  ['landing_doctors', 'Landing Doctors'],
  ['categories', 'Doctor Categories'],
  ['pricing_plans', 'Pricing Plans (website)'],
  ['update_alerts', 'Update Alerts (publish)'],
  ['sms_settings', 'SMS Settings'],
  ['doctor_plans', 'Doctor Plans / Subscriptions'],
  ['system_settings', 'System Settings'],
  ['view_reports', 'View Reports / Collections']
];

export const TEAM_ROLE_PRESETS = {
  sub_admin: [
    'view_dashboard',
    'manage_doctors',
    'landing_doctors',
    'categories',
    'pricing_plans',
    'update_alerts',
    'sms_settings',
    'doctor_plans',
    'view_reports'
  ],
  marketing_officer: ['view_dashboard', 'landing_doctors', 'update_alerts', 'view_reports']
};

export const TEAM_ROLE_LABELS = {
  sub_admin: 'Sub Admin',
  marketing_officer: 'Marketing Officer'
};

// adminUser: main admin has role 'admin' (all permissions); team members
// have role 'team' + permissions array from login.
export function adminCan(adminUser, permission) {
  if (!adminUser) return false;
  if (adminUser.role === 'admin') return true;
  if (adminUser.role === 'team') {
    return Array.isArray(adminUser.permissions) && adminUser.permissions.includes(permission);
  }
  return false;
}

export function isMainAdmin(adminUser) {
  return adminUser?.role === 'admin';
}
