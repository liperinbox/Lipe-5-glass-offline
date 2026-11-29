export type UserRole = 'admin' | 'user';

export const ADMIN_EMAIL_WHITELIST = [
  'liper.inbox@gmail.com',
  'repilyevrah@gmail.com',
] as const;

const ADMIN_EMAIL_SET = new Set<string>(
  ADMIN_EMAIL_WHITELIST.map((email) => email.trim().toLowerCase())
);

export function normalizeAuthEmail(email?: string | null): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function isWhitelistedAdminEmail(email?: string | null): boolean {
  const normalized = normalizeAuthEmail(email);
  return normalized.length > 0 && ADMIN_EMAIL_SET.has(normalized);
}

export function resolveUserRole(
  email?: string | null,
  emailVerified = true
): { role: UserRole; isAdmin: boolean } {
  const isAdmin = Boolean(emailVerified && isWhitelistedAdminEmail(email));
  return {
    role: isAdmin ? 'admin' : 'user',
    isAdmin,
  };
}

export interface AdminFeatureDifference {
  id: string;
  title: string;
  description: string;
}

export const ADMIN_FEATURE_DIFFERENCES: AdminFeatureDifference[] = [
  {
    id: 'admin-header-badge',
    title: 'Admin Header Badge',
    description:
      'Displays the clickable ADMIN badge beside notifications; hidden on regular accounts.',
  },
  {
    id: 'registered-users-directory',
    title: 'Registered Users Directory',
    description:
      'View all registered app accounts with avatars, nicknames, signup dates, and admin row highlights.',
  },
  {
    id: 'upcoming-feature-planner',
    title: 'Upcoming Feature Planner',
    description:
      'Create, edit, and copy multi-note feature plans synced directly to your private admin cloud space.',
  },
  {
    id: 'auto-whitelist-role',
    title: 'Automatic Role Restoration',
    description:
      'Reassigns admin status automatically on login or re-registration for whitelisted emails.',
  },
  {
    id: 'server-verified-rules',
    title: 'Verified Rule Privileges',
    description:
      'Cloud database rules permit user directory reads and admin tools only for verified admin emails.',
  },
];

