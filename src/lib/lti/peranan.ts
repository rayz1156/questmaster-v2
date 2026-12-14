export type PerananLti = 'pengajar' | 'pelajar' | 'tidak_disokong';

const perananKonteks = (roles: string[]) =>
  roles.map(r => r.replace(/^(?:https?:\/\/purl\.imsglobal\.org\/vocab\/lis\/v2\/)?membership#/, ''));

// KZ-LTI-F: memilih aktiviti lebih ketat daripada pelancaran; ContentDeveloper sahaja tidak cukup.
export function bolehDeepLink(roles: string[]) {
  return perananKonteks(roles).some(r => r === 'Instructor' || r === 'Administrator');
}

export function petakanPeranan(roles: string[]): PerananLti {
  const peranan = perananKonteks(roles);
  if (peranan.some(r => ['Instructor', 'ContentDeveloper', 'Administrator'].includes(r))) return 'pengajar';
  return peranan.includes('Learner') ? 'pelajar' : 'tidak_disokong';
}
