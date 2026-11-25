// First-login onboarding for drivers. The flag lives on the backend
// (`driverOnboardingSeen`); a local pending key only covers a failed save.

export const driverOnboardingPendingKey = userId => `driverOnboardingPending:${userId}`;

// `driverOnboardingSeen` and `pending` are null until known: show nothing on doubt.
export function shouldShowDriverOnboarding({
  token, loading = false, role, needsProfileSetup, driverOnboardingSeen, pending, focused = true,
}) {
  return Boolean(token) && !loading && focused &&
    role === 'DRIVER' && needsProfileSetup === false &&
    driverOnboardingSeen === false && pending === false;
}

export function readDriverOnboardingSeen(payload) {
  return typeof payload?.driverOnboardingSeen === 'boolean' ? payload.driverOnboardingSeen : null;
}
