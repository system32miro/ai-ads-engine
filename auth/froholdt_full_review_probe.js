export function createDemoSession(user, token) {
  if (!user || !token) {
    throw new Error('missing credentials');
  }

  return {
    userId: user.id,
    token,
    issuedAt: new Date().toISOString(),
    expiresInSeconds: 3600,
  };
}

export function canAccessAdsDashboard(session) {
  return Boolean(session && session.token && session.userId);
}
