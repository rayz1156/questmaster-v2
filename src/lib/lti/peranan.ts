export type PerananLti = 'pengajar' | 'pelajar' | 'tidak_disokong';

export function petakanPeranan(roles: string[]): PerananLti {
  const peranan = roles.map(r => r.replace(/^(?:https?:\/\/purl\.imsglobal\.org\/vocab\/lis\/v2\/)?membership#/, ''));
  if (peranan.some(r => ['Instructor', 'ContentDeveloper', 'Administrator'].includes(r))) return 'pengajar';
  return peranan.includes('Learner') ? 'pelajar' : 'tidak_disokong';
}
